'use strict';
// Administration and moderation (SRS FR-22 and UI 4.1). Every route requires an administrator session.
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAdmin } = require('../middleware/auth');
const { removeImage } = require('../services/upload');
const { notify } = require('../services/notify');

async function deletePostWithFiles(id) {
  const imgs = (await db.query('SELECT image_url FROM post_images WHERE post_id=$1', [id])).rows;
  const r = await db.query('DELETE FROM community_posts WHERE id=$1', [id]);
  imgs.forEach(i => removeImage(i.image_url));
  return r.rowCount;
}

module.exports = function register(router) {
  router.get('/api/admin/stats', requireAdmin, async () => {
    const q = async sql => (await db.query(sql)).rows[0].n;
    return {
      users: await q('SELECT count(*)::int n FROM users'),
      suspended: await q('SELECT count(*)::int n FROM users WHERE is_suspended'),
      posts: await q('SELECT count(*)::int n FROM community_posts'),
      trips: await q('SELECT count(*)::int n FROM trips'),
      active_searches: await q(`SELECT count(*)::int n FROM companion_searches WHERE status='active'`),
      open_reports: await q(`SELECT count(*)::int n FROM reports WHERE status='open'`)
    };
  });

  router.get('/api/admin/reports', requireAdmin, async ctx => {
    const status = ['open', 'resolved', 'dismissed'].includes(ctx.query.status) ? ctx.query.status : 'open';
    const { rows } = await db.query(
      `SELECT r.id, r.reason, r.details, r.status, r.resolution, r.created_at,
              rep.username AS reporter, tu.id AS target_id, tu.username AS target, tu.is_suspended AS target_suspended,
              cp.id AS post_id, cp.caption, pl.name AS place_name,
              (SELECT image_url FROM post_images pi WHERE pi.post_id=cp.id ORDER BY position LIMIT 1) AS image
         FROM reports r
         JOIN users rep ON rep.id=r.reporter_id
         LEFT JOIN users tu ON tu.id=r.reported_user_id
         LEFT JOIN community_posts cp ON cp.id=r.post_id
         LEFT JOIN places pl ON pl.id=cp.place_id
        WHERE r.status=$1 ORDER BY r.created_at DESC LIMIT 100`, [status]);
    return { reports: rows };
  });

  // action: dismiss | remove_post | suspend_user
  router.post('/api/admin/reports/:id/resolve', requireAdmin, async ctx => {
    const id = v.id(ctx.params.id);
    const rep = (await db.query('SELECT * FROM reports WHERE id=$1', [id])).rows[0];
    if (!rep) throw new HttpError(404, 'We could not find that report.', 'NOT_FOUND');
    if (rep.status !== 'open') throw new HttpError(409, 'This report has already been handled.', 'INVALID_STATE');
    const action = ctx.body.action;
    let resolution;
    if (action === 'dismiss') {
      await db.query(`UPDATE reports SET status='dismissed', resolution=$1, handled_by=$2 WHERE id=$3`, [v.str(ctx.body.note, 300) || 'No action needed.', ctx.user.id, id]);
      return { status: 'dismissed' };
    }
    if (action === 'remove_post') {
      if (!rep.post_id) throw bad('This report is not about a post.', 'VALIDATION');
      await deletePostWithFiles(rep.post_id);
      resolution = 'Post removed.';
      if (rep.reported_user_id) await notify(rep.reported_user_id, 'system', 'One of your posts was removed by a moderator for breaking community guidelines.', 'community.html');
    } else if (action === 'suspend_user') {
      if (!rep.reported_user_id) throw bad('This report has no user to suspend.', 'VALIDATION');
      const t = (await db.query('SELECT role FROM users WHERE id=$1', [rep.reported_user_id])).rows[0];
      if (!t || t.role === 'admin') throw new HttpError(403, 'Administrator accounts cannot be suspended here.', 'FORBIDDEN');
      await db.query('UPDATE users SET is_suspended=TRUE WHERE id=$1', [rep.reported_user_id]);
      await db.query('DELETE FROM sessions WHERE user_id=$1', [rep.reported_user_id]);
      await db.query(`UPDATE companion_searches SET status='stopped' WHERE user_id=$1 AND status='active'`, [rep.reported_user_id]);
      resolution = 'User suspended.';
    } else throw bad('Choose dismiss, remove_post or suspend_user.', 'VALIDATION');
    await db.query(`UPDATE reports SET status='resolved', resolution=$1, handled_by=$2 WHERE id=$3`, [resolution + (ctx.body.note ? ' ' + v.str(ctx.body.note, 200) : ''), ctx.user.id, id]);
    return { status: 'resolved' };
  });

  router.get('/api/admin/users', requireAdmin, async ctx => {
    const q = v.str(ctx.query.q, 60);
    const { rows } = await db.query(
      `SELECT u.id, u.username, u.email, u.role, u.is_suspended, u.is_demo, u.created_at,
              (SELECT count(*) FROM community_posts cp WHERE cp.user_id=u.id)::int AS posts,
              (SELECT count(*) FROM reports r WHERE r.reported_user_id=u.id)::int AS reports
         FROM users u WHERE ($1 = '' OR u.username ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%')
        ORDER BY u.created_at DESC LIMIT 100`, [q]);
    return { users: rows };
  });

  router.post('/api/admin/users/:id/suspend', requireAdmin, async ctx => {
    const id = v.id(ctx.params.id);
    if (id === ctx.user.id) throw new HttpError(403, 'You cannot suspend your own account.', 'FORBIDDEN');
    const t = (await db.query('SELECT role FROM users WHERE id=$1', [id])).rows[0];
    if (!t) throw new HttpError(404, 'We could not find that user.', 'NOT_FOUND');
    if (t.role === 'admin') throw new HttpError(403, 'Administrator accounts cannot be suspended here.', 'FORBIDDEN');
    const suspend = ctx.body.suspended !== false;
    await db.query('UPDATE users SET is_suspended=$1 WHERE id=$2', [suspend, id]);
    if (suspend) {
      await db.query('DELETE FROM sessions WHERE user_id=$1', [id]);
      await db.query(`UPDATE companion_searches SET status='stopped' WHERE user_id=$1 AND status='active'`, [id]);
    }
    return { suspended: suspend };
  });

  router.get('/api/admin/posts', requireAdmin, async ctx => {
    const q = v.str(ctx.query.q, 60);
    const { rows } = await db.query(
      `SELECT cp.id, cp.caption, cp.created_at, cp.is_seed, u.username, pl.name AS place_name,
              (SELECT image_url FROM post_images pi WHERE pi.post_id=cp.id ORDER BY position LIMIT 1) AS image
         FROM community_posts cp JOIN users u ON u.id=cp.user_id JOIN places pl ON pl.id=cp.place_id
        WHERE ($1='' OR cp.caption ILIKE '%'||$1||'%' OR u.username ILIKE '%'||$1||'%' OR pl.name ILIKE '%'||$1||'%')
        ORDER BY cp.created_at DESC LIMIT 100`, [q]);
    return { posts: rows };
  });

  router.del('/api/admin/posts/:id', requireAdmin, async ctx => {
    const n = await deletePostWithFiles(v.id(ctx.params.id));
    if (!n) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
    return { deleted: true };
  });
};
