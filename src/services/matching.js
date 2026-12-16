'use strict';
// Companion matching (SRS 2.2.5): similar destinations + overlapping dates. Nobody is ever auto-connected.
const db = require('../config/db');
const { ageFrom } = require('../middleware/auth');
const { publicUser, dateOnly } = require('../lib/shape');
const { notify } = require('./notify');

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const MS = 86400000;
const day = d => Math.round(new Date(dateOnly(d) + 'T00:00:00Z').getTime() / MS);

/** Destination names both searches share (exact match, or one name contains the other when 4+ letters). */
function sharedDestinations(a, b) {
  const out = [];
  for (const x of a) {
    const nx = norm(x);
    if (b.some(y => { const ny = norm(y); return nx === ny || (nx.length >= 4 && ny.length >= 4 && (nx.includes(ny) || ny.includes(nx))); })) out.push(x);
  }
  return out;
}

function overlapDays(a, b) {
  const s = Math.max(day(a.start_date), day(b.start_date)), e = Math.min(day(a.end_date), day(b.end_date));
  return Math.max(0, e - s + 1);
}

/** Compatibility out of 100, built only from facts both people entered. Returns the breakdown too. */
function compatibility(a, b, shared) {
  const lenA = day(a.end_date) - day(a.start_date) + 1, lenB = day(b.end_date) - day(b.start_date) + 1;
  const overlap = overlapDays(a, b);
  const destinations = Math.round(40 * Math.min(1, shared.length / Math.max(1, Math.min(a.destinations.length, b.destinations.length))));
  const dates = Math.round(30 * Math.min(1, overlap / Math.max(1, Math.min(lenA, lenB))));
  const ia = (a.interests || []).map(norm), ib = (b.interests || []).map(norm);
  const sharedInterests = ia.filter(x => ib.includes(x));
  const interests = ia.length && ib.length ? Math.round(20 * Math.min(1, sharedInterests.length / Math.min(ia.length, ib.length))) : 0;
  const order = ['budget', 'balanced', 'comfort'];
  const style = a.travel_style && b.travel_style
    ? (a.travel_style === b.travel_style ? 10 : Math.abs(order.indexOf(a.travel_style) - order.indexOf(b.travel_style)) === 1 ? 5 : 0) : 0;
  return {
    score: destinations + dates + interests + style,
    breakdown: { destinations, dates, interests, style },
    overlap_days: overlap, shared_destinations: shared, shared_interests: sharedInterests
  };
}

/** Active searches by other eligible users that match `search`. Excludes blocked users and under-18s. */
async function findMatches(search, viewerId) {
  const { rows } = await db.query(
    `SELECT s.id, s.user_id, s.destinations, s.start_date, s.end_date, s.travel_style, s.interests, s.notes,
            u.username, u.gender, u.date_of_birth, p.home_city, p.preferences, p.profile_photo, p.bio
       FROM companion_searches s
       JOIN users u ON u.id = s.user_id AND NOT u.is_suspended
       LEFT JOIN profiles p ON p.user_id = u.id
      WHERE s.status = 'active' AND s.user_id <> $1
        AND daterange(s.start_date, s.end_date, '[]') && daterange($2::date, $3::date, '[]')
        AND u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$1))
      LIMIT 300`, [viewerId, dateOnly(search.start_date), dateOnly(search.end_date)]);

  const conns = (await db.query(
    `SELECT id, sender_id, receiver_id, status FROM connections
      WHERE status IN ('pending','accepted') AND (sender_id=$1 OR receiver_id=$1)`, [viewerId])).rows;

  const out = [];
  for (const r of rows) {
    const shared = sharedDestinations(search.destinations, r.destinations);
    if (!shared.length) continue;
    const c = compatibility(search, r, shared);
    const conn = conns.find(x => x.sender_id === r.user_id || x.receiver_id === r.user_id);
    out.push({
      search: { id: r.id, destinations: r.destinations, start_date: dateOnly(r.start_date), end_date: dateOnly(r.end_date), travel_style: r.travel_style, interests: r.interests, notes: r.notes },
      user: publicUser({ id: r.user_id, username: r.username, gender: r.gender, date_of_birth: r.date_of_birth, home_city: r.home_city, preferences: r.preferences, profile_photo: r.profile_photo, bio: r.bio }),
      compatibility: c,
      connection: conn ? { id: conn.id, status: conn.status, direction: conn.sender_id === viewerId ? 'outgoing' : 'incoming' } : null
    });
  }
  return out.sort((a, b) => b.compatibility.score - a.compatibility.score);
}

const fmt = d => new Date(dateOnly(d) + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Creates match notifications for both sides, tied to the specific searches. Duplicates are ignored by a unique index. */
async function notifyMatches(search, user) {
  const matches = (await findMatches(search, user.id)).slice(0, 10);
  for (const m of matches) {
    await notify(m.user.id, 'match',
      `${user.username} is travelling to ${m.compatibility.shared_destinations.join(', ')} on dates that overlap with your search (${fmt(m.search.start_date)} to ${fmt(m.search.end_date)}).`,
      `companions.html?search=${m.search.id}`, m.search.id, search.id);
    await notify(user.id, 'match',
      `${m.user.username} is also going to ${m.compatibility.shared_destinations.join(', ')} around ${fmt(m.search.start_date)} to ${fmt(m.search.end_date)}.`,
      `companions.html?search=${search.id}`, search.id, m.search.id);
  }
  return matches.length;
}

module.exports = { findMatches, notifyMatches, sharedDestinations, compatibility, overlapDays, ageFrom };
