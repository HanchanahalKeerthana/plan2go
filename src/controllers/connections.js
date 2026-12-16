'use strict';
// Connection requests, private one-to-one chat, blocking and reporting (SRS FR-17, FR-18, FR-22).
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAuth } = require('../middleware/auth');
const { publicUser, dateOnly } = require('../lib/shape');
const { notify } = require('../services/notify');
const { findMatches } = require('../services/matching');

const REPORT_REASONS = ['spam', 'harassment', 'inappropriate', 'fake-profile', 'unsafe', 'other'];

async function isBlocked(a, b) {
  return (await db.query(
    'SELECT 1 FROM user_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [a, b])).rowCount > 0;
}

/** Returns the connection row only if `userId` is a participant. */
async function participantConnection(id, userId) {
  const c = (await db.query('SELECT * FROM connections WHERE id=$1 AND (sender_id=$2 OR receiver_id=$2)', [id, userId])).rows[0];
  if (!c) throw new HttpError(404, 'We could not find that connection.', 'NOT_FOUND');
  return c;
}

/** Chat is only available for an accepted, unblocked connection between two active accounts. */
async function chatConnection(id, userId) {
  const c = await participantConnection(id, userId);
  const otherId = c.sender_id === userId ? c.receiver_id : c.sender_id;
  const unavailable = () => new HttpError(403, 'This conversation is no longer available.', 'CHAT_UNAVAILABLE');
  if (c.status !== 'accepted') throw unavailable();
  if (await isBlocked(userId, otherId)) throw unavailable();
  const other = (await db.query('SELECT is_suspended FROM users WHERE id=$1', [otherId])).rows[0];
  if (!other || other.is_suspended) throw unavailable();
  return { c, otherId };
}

const searchSummary = r => r && r.id ? { id: r.id, destinations: r.destinations, start_date: dateOnly(r.start_date), end_date: dateOnly(r.end_date), status: r.status } : null;

module.exports = function register(router) {
  // ---------------------------------------------------------------- connections
  router.get('/api/connections', requireAuth, async ctx => {
    const me = ctx.user.id;
    const { rows } = await db.query(
      `SELECT c.id, c.status, c.sender_id, c.receiver_id, c.created_at, c.responded_at,
              u.id AS oid, u.username, u.gender, u.date_of_birth, pr.home_city, pr.preferences, pr.profile_photo, pr.bio,
              ms.id AS ms_id, ms.destinations AS ms_dest, ms.start_date AS ms_start, ms.end_date AS ms_end, ms.status AS ms_status,
              os.id AS os_id, os.destinations AS os_dest, os.start_date AS os_start, os.end_date AS os_end, os.status AS os_status,
              (SELECT count(*) FROM messages m WHERE m.connection_id=c.id AND m.sender_id<>$1 AND m.read_at IS NULL)::int AS unread,
              (SELECT json_build_object('body', m.body, 'created_at', m.created_at, 'mine', m.sender_id=$1)
                 FROM messages m WHERE m.connection_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_message
         FROM connections c
         JOIN users u ON u.id = CASE WHEN c.sender_id=$1 THEN c.receiver_id ELSE c.sender_id END AND NOT u.is_suspended
         LEFT JOIN profiles pr ON pr.user_id=u.id
         LEFT JOIN companion_searches ms ON ms.id = CASE WHEN c.sender_id=$1 THEN c.sender_search_id ELSE c.receiver_search_id END
         LEFT JOIN companion_searches os ON os.id = CASE WHEN c.sender_id=$1 THEN c.receiver_search_id ELSE c.sender_search_id END
        WHERE (c.sender_id=$1 OR c.receiver_id=$1) AND c.status IN ('pending','accepted')
          AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
        ORDER BY c.created_at DESC`, [me]);
    const shape = r => ({
      id: r.id, status: r.status, direction: r.sender_id === me ? 'outgoing' : 'incoming',
      created_at: r.created_at, responded_at: r.responded_at,
      user: publicUser({ id: r.oid, username: r.username, gender: r.gender, date_of_birth: r.date_of_birth, home_city: r.home_city, preferences: r.preferences, profile_photo: r.profile_photo, bio: r.bio }),
      my_search: searchSummary({ id: r.ms_id, destinations: r.ms_dest, start_date: r.ms_start, end_date: r.ms_end, status: r.ms_status }),
      their_search: searchSummary({ id: r.os_id, destinations: r.os_dest, start_date: r.os_start, end_date: r.os_end, status: r.os_status }),
      unread: r.unread, last_message: r.last_message
    });
    const all = rows.map(shape);
    return {
      incoming: all.filter(c => c.status === 'pending' && c.direction === 'incoming'),
      outgoing: all.filter(c => c.status === 'pending' && c.direction === 'outgoing'),
      accepted: all.filter(c => c.status === 'accepted')
    };
  });

  router.post('/api/connections', requireAuth, async ctx => {
    const me = ctx.user;
    const mySearchId = v.id(ctx.body.sender_search_id, 'your search');
    const theirSearchId = v.id(ctx.body.receiver_search_id, 'their search');
    const mine = (await db.query(`SELECT * FROM companion_searches WHERE id=$1 AND user_id=$2 AND status='active'`, [mySearchId, me.id])).rows[0];
    if (!mine) throw new HttpError(404, 'Choose one of your active searches.', 'NOT_FOUND');
    const theirs = (await db.query(`SELECT * FROM companion_searches WHERE id=$1 AND status='active'`, [theirSearchId])).rows[0];
    if (!theirs || theirs.user_id === me.id) throw new HttpError(404, 'That search is no longer available.', 'NOT_FOUND');
    if (await isBlocked(me.id, theirs.user_id)) throw new HttpError(403, 'You cannot send a request to this traveller.', 'BLOCKED');
    // The two searches must really match (similar destination and overlapping dates).
    const ok = (await findMatches(mine, me.id)).some(m => m.search.id === theirSearchId);
    if (!ok) throw new HttpError(409, 'These searches no longer match.', 'NO_MATCH');
    let c;
    try {
      c = (await db.query(
        `INSERT INTO connections (sender_id, receiver_id, sender_search_id, receiver_search_id) VALUES ($1,$2,$3,$4) RETURNING id, status`,
        [me.id, theirs.user_id, mySearchId, theirSearchId])).rows[0];
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'You already have a pending or accepted connection with this traveller.', 'DUPLICATE');
      throw e;
    }
    await notify(theirs.user_id, 'request', `${me.username} would like to travel with you. Review the request.`, `connections.html`, theirSearchId, mySearchId);
    return ctx.json(201, { connection: c });
  });

  // action: accept | decline (receiver), cancel (sender, while pending), disconnect (either, once accepted)
  router.put('/api/connections/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const c = await participantConnection(id, ctx.user.id);
    const isReceiver = c.receiver_id === ctx.user.id;
    const action = ctx.body.action;
    const otherId = isReceiver ? c.sender_id : c.receiver_id;
    const set = async status => { await db.query('UPDATE connections SET status=$1, responded_at=now() WHERE id=$2', [status, id]); return { status }; };

    if (action === 'accept' || action === 'decline') {
      if (!isReceiver || c.status !== 'pending') throw new HttpError(409, 'This request cannot be answered.', 'INVALID_STATE');
      if (action === 'decline') return set('declined');
      if (await isBlocked(ctx.user.id, otherId)) throw new HttpError(403, 'You cannot accept this request.', 'BLOCKED');
      const out = await set('accepted');
      await notify(otherId, 'accepted', `${ctx.user.username} accepted your request. You can now chat.`, `connections.html?c=${id}`, c.sender_search_id, c.receiver_search_id);
      return out;
    }
    if (action === 'cancel') {
      if (isReceiver || c.status !== 'pending') throw new HttpError(409, 'This request cannot be cancelled.', 'INVALID_STATE');
      return set('cancelled');
    }
    if (action === 'disconnect') {
      if (c.status !== 'accepted') throw new HttpError(409, 'This connection is not active.', 'INVALID_STATE');
      return set('cancelled');
    }
    throw bad('Unknown action.', 'VALIDATION');
  });

  // ---------------------------------------------------------------- chat
  router.get('/api/connections/:id/messages', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const { otherId } = await chatConnection(id, ctx.user.id);
    const after = Math.max(parseInt(ctx.query.after, 10) || 0, 0);
    const { rows } = await db.query(
      `SELECT id, sender_id, body, created_at FROM (
         SELECT id, sender_id, body, created_at FROM messages WHERE connection_id=$1 AND id>$2 ORDER BY id DESC LIMIT 200
       ) t ORDER BY id`, [id, after]);
    await db.query('UPDATE messages SET read_at=now() WHERE connection_id=$1 AND sender_id<>$2 AND read_at IS NULL', [id, ctx.user.id]);
    await db.query(`UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND type='message' AND link=$2`, [ctx.user.id, `connections.html?c=${id}`]);
    const other = (await db.query('SELECT username FROM users WHERE id=$1', [otherId])).rows[0];
    return { with: { id: otherId, username: other.username }, messages: rows.map(m => ({ id: m.id, body: m.body, created_at: m.created_at, mine: m.sender_id === ctx.user.id })) };
  });

  router.post('/api/connections/:id/messages', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const { otherId } = await chatConnection(id, ctx.user.id);
    const body = typeof ctx.body.body === 'string' ? ctx.body.body.trim() : '';
    if (!body) throw bad('Write a message first.', 'VALIDATION');
    if (body.length > 2000) throw bad('Messages can be up to 2000 characters.', 'VALIDATION');
    const m = (await db.query('INSERT INTO messages (connection_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id, body, created_at', [id, ctx.user.id, body])).rows[0];
    const link = `connections.html?c=${id}`;
    const pending = await db.query(`SELECT 1 FROM notifications WHERE user_id=$1 AND type='message' AND link=$2 AND NOT is_read`, [otherId, link]);
    if (!pending.rowCount) await notify(otherId, 'message', `New message from ${ctx.user.username}.`, link);
    return ctx.json(201, { message: { id: m.id, body: m.body, created_at: m.created_at, mine: true } });
  });

  // ---------------------------------------------------------------- blocking
  router.get('/api/blocks', requireAuth, async ctx => {
    const { rows } = await db.query(
      `SELECT u.id, u.username, b.created_at FROM user_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=$1 ORDER BY b.created_at DESC`, [ctx.user.id]);
    return { blocks: rows };
  });
  router.post('/api/blocks', requireAuth, async ctx => {
    const target = v.id(ctx.body.user_id, 'user');
    if (target === ctx.user.id) throw bad('You cannot block yourself.', 'VALIDATION');
    const exists = await db.query('SELECT 1 FROM users WHERE id=$1', [target]);
    if (!exists.rowCount) throw new HttpError(404, 'We could not find that user.', 'NOT_FOUND');
    await db.query('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [ctx.user.id, target]);
    await db.query(
      `UPDATE connections SET status='cancelled', responded_at=now()
        WHERE status IN ('pending','accepted') AND ((sender_id=$1 AND receiver_id=$2) OR (sender_id=$2 AND receiver_id=$1))`, [ctx.user.id, target]);
    return { blocked: true };
  });
  router.del('/api/blocks/:user_id', requireAuth, async ctx => {
    await db.query('DELETE FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2', [ctx.user.id, v.id(ctx.params.user_id)]);
    return { blocked: false };
  });

  // ---------------------------------------------------------------- reports
  router.post('/api/reports', requireAuth, async ctx => {
    const reason = v.str(ctx.body.reason, 40);
    if (!REPORT_REASONS.includes(reason)) throw bad('Choose a reason for your report.', 'VALIDATION', { errors: { reason: 'Choose a reason.' } });
    let userId = ctx.body.user_id ? v.id(ctx.body.user_id, 'user') : null;
    const postId = ctx.body.post_id ? v.id(ctx.body.post_id, 'post') : null;
    if (!userId && !postId) throw bad('Say what you are reporting.', 'VALIDATION');
    if (postId) {
      const p = (await db.query('SELECT user_id FROM community_posts WHERE id=$1', [postId])).rows[0];
      if (!p) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
      userId = p.user_id;
    }
    if (userId === ctx.user.id) throw bad('You cannot report yourself.', 'VALIDATION');
    const dup = await db.query(
      `SELECT 1 FROM reports WHERE reporter_id=$1 AND status='open' AND reported_user_id IS NOT DISTINCT FROM $2 AND post_id IS NOT DISTINCT FROM $3`, [ctx.user.id, userId, postId]);
    if (dup.rowCount) return { reported: true, already: true };
    await db.query('INSERT INTO reports (reporter_id, reported_user_id, post_id, reason, details) VALUES ($1,$2,$3,$4,$5)',
      [ctx.user.id, userId, postId, reason, v.str(ctx.body.details, 500) || null]);
    return ctx.json(201, { reported: true });
  });
};
