'use strict';
// Companion searches and matches (SRS FR-15 to FR-19). Searches never overlap in time while active.
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAuth, ageFrom } = require('../middleware/auth');
const { dateOnly } = require('../lib/shape');
const { findMatches, notifyMatches } = require('../services/matching');

const STYLES = ['budget', 'balanced', 'comfort'];
const SEARCH_COLS = 'id, user_id, destinations, start_date, end_date, status, travel_style, interests, notes, created_at';

const shape = r => ({
  id: r.id, destinations: r.destinations, start_date: dateOnly(r.start_date), end_date: dateOnly(r.end_date),
  status: r.status, travel_style: r.travel_style, interests: r.interests, notes: r.notes, created_at: r.created_at
});

/** Only adults can use companion features (SRS 2.3). */
function requireAdult(ctx) {
  const age = ageFrom(ctx.user.date_of_birth);
  if (age === null) throw new HttpError(403, 'Add your date of birth to your profile to use companion search.', 'DOB_REQUIRED');
  if (age < 18) throw new HttpError(403, 'Companion features are for travellers aged 18 and over.', 'AGE_REQUIRED');
}

async function conflictingSearch(userId, start, end, ignoreId = 0) {
  const r = await db.query(
    `SELECT ${SEARCH_COLS} FROM companion_searches
      WHERE user_id=$1 AND status='active' AND id<>$4 AND daterange(start_date,end_date,'[]') && daterange($2::date,$3::date,'[]') LIMIT 1`,
    [userId, start, end, ignoreId]);
  return r.rows[0] ? shape(r.rows[0]) : null;
}

function parseSearch(b) {
  const errors = {};
  const destinations = v.strArray(b.destinations, 5, 80);
  if (!destinations.length) errors.destinations = 'Add at least one destination.';
  const s = v.parseDate(b.start_date), e = v.parseDate(b.end_date);
  if (!s) errors.start_date = 'Enter a valid start date.';
  else if (b.start_date < v.todayISO()) errors.start_date = 'The start date cannot be in the past.';
  if (!e) errors.end_date = 'Enter a valid end date.';
  else if (s && e < s) errors.end_date = 'The end date cannot be before the start date.';
  else if (s && e && v.daysBetween(s, e) > 90) errors.end_date = 'Searches can cover up to 90 days.';
  const style = b.travel_style ? v.str(b.travel_style, 12) : null;
  if (style && !STYLES.includes(style)) errors.travel_style = 'Choose budget, balanced or comfort.';
  if (Object.keys(errors).length) throw bad('Please fix the highlighted fields.', 'VALIDATION', { errors });
  return { destinations, start_date: b.start_date, end_date: b.end_date, travel_style: style, interests: v.strArray(b.interests, 8, 30), notes: v.str(b.notes, 300) || null };
}

function overlapError(c) {
  return new HttpError(409,
    `You already have an active search for ${c.destinations.join(', ')} from ${c.start_date} to ${c.end_date}. Active searches cannot overlap. Change the dates, or stop the other search first.`,
    'SEARCH_OVERLAP', { conflict: c, errors: { start_date: 'These dates overlap another active search.' } });
}

async function ownSearch(id, userId) {
  const r = (await db.query(`SELECT ${SEARCH_COLS} FROM companion_searches WHERE id=$1 AND user_id=$2`, [id, userId])).rows[0];
  if (!r) throw new HttpError(404, 'We could not find that search.', 'NOT_FOUND');
  return r;
}

module.exports = function register(router) {
  router.get('/api/companion-searches', requireAuth, async ctx => {
    const age = ageFrom(ctx.user.date_of_birth);
    const { rows } = await db.query(`SELECT ${SEARCH_COLS} FROM companion_searches WHERE user_id=$1 ORDER BY (status='active') DESC, start_date`, [ctx.user.id]);
    const searches = [];
    for (const r of rows) {
      const s = shape(r);
      s.match_count = r.status === 'active' && age !== null && age >= 18 ? (await findMatches(r, ctx.user.id)).length : 0;
      searches.push(s);
    }
    return { searches, eligible: age !== null && age >= 18, age_known: age !== null };
  });

  router.post('/api/companion-searches', requireAuth, async ctx => {
    requireAdult(ctx);
    const input = parseSearch(ctx.body);
    const clash = await conflictingSearch(ctx.user.id, input.start_date, input.end_date);
    if (clash) throw overlapError(clash);
    let row;
    try {
      row = (await db.query(
        `INSERT INTO companion_searches (user_id,destinations,start_date,end_date,travel_style,interests,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${SEARCH_COLS}`,
        [ctx.user.id, input.destinations, input.start_date, input.end_date, input.travel_style, input.interests, input.notes])).rows[0];
    } catch (e) {
      if (e.code === '23P01') throw overlapError(await conflictingSearch(ctx.user.id, input.start_date, input.end_date) || { destinations: [], start_date: input.start_date, end_date: input.end_date });
      throw e;
    }
    const found = await notifyMatches(row, ctx.user);
    return ctx.json(201, { search: shape(row), matches_found: found });
  });

  router.put('/api/companion-searches/:id', requireAuth, async ctx => {
    requireAdult(ctx);
    const id = v.id(ctx.params.id);
    const cur = await ownSearch(id, ctx.user.id);
    if (cur.status !== 'active') throw new HttpError(409, 'Only active searches can be edited. Reactivate it first.', 'NOT_ACTIVE');
    const input = parseSearch(ctx.body);
    const clash = await conflictingSearch(ctx.user.id, input.start_date, input.end_date, id);
    if (clash) throw overlapError(clash);
    let row;
    try {
      row = (await db.query(
        `UPDATE companion_searches SET destinations=$1,start_date=$2,end_date=$3,travel_style=$4,interests=$5,notes=$6
          WHERE id=$7 RETURNING ${SEARCH_COLS}`,
        [input.destinations, input.start_date, input.end_date, input.travel_style, input.interests, input.notes, id])).rows[0];
    } catch (e) {
      if (e.code === '23P01') throw overlapError(await conflictingSearch(ctx.user.id, input.start_date, input.end_date, id) || cur);
      throw e;
    }
    const found = await notifyMatches(row, ctx.user);
    return { search: shape(row), matches_found: found };
  });

  // action: found (Found Companion), stop (no longer searching), reactivate
  router.post('/api/companion-searches/:id/status', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const cur = await ownSearch(id, ctx.user.id);
    const map = { found: 'found', stop: 'stopped', reactivate: 'active' };
    const next = map[ctx.body.action];
    if (!next) throw bad('Choose found, stop or reactivate.', 'VALIDATION');
    if (next === 'active') {
      requireAdult(ctx);
      if (cur.start_date < new Date(new Date().toDateString())) throw new HttpError(409, 'This search has already started. Create a new one with new dates.', 'PAST');
      const clash = await conflictingSearch(ctx.user.id, dateOnly(cur.start_date), dateOnly(cur.end_date), id);
      if (clash) throw overlapError(clash);
    }
    let row;
    try { row = (await db.query(`UPDATE companion_searches SET status=$1 WHERE id=$2 RETURNING ${SEARCH_COLS}`, [next, id])).rows[0]; }
    catch (e) { if (e.code === '23P01') throw overlapError(cur); throw e; }
    if (next === 'active') await notifyMatches(row, ctx.user);
    return { search: shape(row) };
  });

  router.del('/api/companion-searches/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    await ownSearch(id, ctx.user.id);
    await db.query('DELETE FROM companion_searches WHERE id=$1', [id]);
    return { deleted: true };
  });

  router.get('/api/companion-searches/:id/matches', requireAuth, async ctx => {
    requireAdult(ctx);
    const id = v.id(ctx.params.id);
    const row = await ownSearch(id, ctx.user.id);
    const matches = row.status === 'active' ? await findMatches(row, ctx.user.id) : [];
    return { search: shape(row), matches };
  });
};
