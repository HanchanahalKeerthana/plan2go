'use strict';
// In-app notifications with read / unread state (SRS FR-20).
const db = require('../config/db');
const v = require('../lib/validate');
const { requireAuth } = require('../middleware/auth');
const { dateOnly } = require('../lib/shape');

module.exports = function register(router) {
  router.get('/api/notifications', requireAuth, async ctx => {
    const unreadOnly = ctx.query.unread === '1';
    const limit = Math.min(Math.max(parseInt(ctx.query.limit, 10) || 30, 1), 100);
    const { rows } = await db.query(
      `SELECT n.id, n.type, n.message, n.link, n.is_read, n.created_at, n.search_id,
              s.destinations AS s_dest, s.start_date AS s_start, s.end_date AS s_end
         FROM notifications n LEFT JOIN companion_searches s ON s.id=n.search_id
        WHERE n.user_id=$1 ${unreadOnly ? 'AND NOT n.is_read' : ''} ORDER BY n.created_at DESC, n.id DESC LIMIT $2`, [ctx.user.id, limit]);
    const unread = (await db.query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT is_read', [ctx.user.id])).rows[0].n;
    return {
      unread,
      notifications: rows.map(r => ({
        id: r.id, type: r.type, message: r.message, link: r.link, is_read: r.is_read, created_at: r.created_at,
        search: r.search_id && r.s_dest ? { id: r.search_id, destinations: r.s_dest, start_date: dateOnly(r.s_start), end_date: dateOnly(r.s_end) } : null
      }))
    };
  });
  router.post('/api/notifications/read-all', requireAuth, async ctx => {
    await db.query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND NOT is_read', [ctx.user.id]);
    return { ok: true };
  });
  router.post('/api/notifications/:id/read', requireAuth, async ctx => {
    await db.query('UPDATE notifications SET is_read=TRUE WHERE id=$1 AND user_id=$2', [v.id(ctx.params.id), ctx.user.id]);
    return { ok: true };
  });
};
