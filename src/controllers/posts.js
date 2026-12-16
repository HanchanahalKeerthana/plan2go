'use strict';
// Community posts: photos with a mandatory valid location, optional caption, likes (SRS FR-13, FR-14).
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAuth } = require('../middleware/auth');
const { fetchPosts } = require('../lib/queries');
const { saveImage, removeImage } = require('../services/upload');
const { haversineKm } = require('../lib/geo');

const MAX_IMAGES = 4;

/** Resolve the posted location to a place id. Existing place, or a new community place from valid coordinates. */
async function resolvePlace(raw, userId, client = db) {
  let loc = raw;
  if (typeof raw === 'string') { try { loc = JSON.parse(raw); } catch { loc = null; } }
  if (!loc || typeof loc !== 'object') throw bad('Choose a location for your post.', 'VALIDATION', { errors: { location: 'Choose a location for your post.' } });
  if (loc.place_id) {
    const r = await client.query('SELECT id FROM places WHERE id=$1', [v.id(loc.place_id, 'place')]);
    if (!r.rowCount) throw bad('That location no longer exists.', 'VALIDATION', { errors: { location: 'That location no longer exists.' } });
    return r.rows[0].id;
  }
  const name = v.str(loc.name, 120);
  let c;
  try { c = v.coords(loc.lat, loc.lng, 'Location'); } catch { c = null; }
  if (!name || !c) throw bad('Choose a valid location from the suggestions.', 'VALIDATION', { errors: { location: 'Choose a valid location from the suggestions.' } });

  const same = await client.query(
    'SELECT id, lat, lng FROM places WHERE lower(name)=lower($1) AND lat BETWEEN $2-0.01 AND $2+0.01 AND lng BETWEEN $3-0.01 AND $3+0.01', [name, c.lat, c.lng]);
  if (same.rowCount) return same.rows[0].id;

  const dests = (await client.query('SELECT id, lat, lng FROM destinations')).rows;
  let destId = null, best = 60;       // attach to a destination when within 60 km
  for (const d of dests) { const km = haversineKm(d, c); if (km < best) { best = km; destId = d.id; } }
  const r = await client.query(
    `INSERT INTO places (destination_id, name, category, description, lat, lng, is_seed, created_by)
     VALUES ($1,$2,'community',NULL,$3,$4,FALSE,$5) RETURNING id`, [destId, name, c.lat, c.lng, userId]);
  return r.rows[0].id;
}

module.exports = function register(router) {
  router.get('/api/posts', requireAuth, async ctx => {
    const where = [], params = [];
    if (ctx.query.mine === '1') { params.push(ctx.user.id); where.push(`cp.user_id=$${params.length}`); }
    if (ctx.query.user_id) { params.push(v.id(ctx.query.user_id)); where.push(`cp.user_id=$${params.length}`); }
    if (ctx.query.place_id) { params.push(v.id(ctx.query.place_id)); where.push(`cp.place_id=$${params.length}`); }
    const q = v.str(ctx.query.q, 60);
    if (q) { params.push('%' + q + '%'); where.push(`(pl.name ILIKE $${params.length} OR cp.caption ILIKE $${params.length} OR d.name ILIKE $${params.length})`); }
    const limit = Math.min(Math.max(parseInt(ctx.query.limit, 10) || 12, 1), 40);
    const offset = Math.max(parseInt(ctx.query.offset, 10) || 0, 0);
    const posts = await fetchPosts(ctx.user.id, where.length ? where.join(' AND ') : 'TRUE', params, { limit: limit + 1, offset });
    return { posts: posts.slice(0, limit), has_more: posts.length > limit };
  });

  router.get('/api/posts/:id', requireAuth, async ctx => {
    const [post] = await fetchPosts(ctx.user.id, 'cp.id=$1', [v.id(ctx.params.id)], { limit: 1 });
    if (!post) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
    return { post };
  });

  router.post('/api/posts', requireAuth, async ctx => {
    const images = ctx.files.filter(f => f.name === 'images');
    if (!images.length) throw bad('Add at least one photo.', 'VALIDATION', { errors: { images: 'Add at least one photo.' } });
    if (images.length > MAX_IMAGES) throw bad(`You can add up to ${MAX_IMAGES} photos.`, 'VALIDATION', { errors: { images: `You can add up to ${MAX_IMAGES} photos.` } });
    const caption = v.str(ctx.body.caption, 1000) || null;
    const placeId = await resolvePlace(ctx.body.location, ctx.user.id);
    const saved = images.map(f => saveImage(f, 'posts'));      // validates type and size before anything is stored
    let postId;
    try {
      const r = await db.query('INSERT INTO community_posts (user_id, place_id, caption) VALUES ($1,$2,$3) RETURNING id', [ctx.user.id, placeId, caption]);
      postId = r.rows[0].id;
      for (let i = 0; i < saved.length; i++) await db.query('INSERT INTO post_images (post_id, image_url, position) VALUES ($1,$2,$3)', [postId, saved[i], i + 1]);
    } catch (e) { saved.forEach(removeImage); throw e; }
    const [post] = await fetchPosts(ctx.user.id, 'cp.id=$1', [postId], { limit: 1 });
    return ctx.json(201, { post });
  });

  router.put('/api/posts/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const own = await db.query('SELECT 1 FROM community_posts WHERE id=$1 AND user_id=$2', [id, ctx.user.id]);
    if (!own.rowCount) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
    const caption = v.str(ctx.body.caption, 1000) || null;
    const placeId = ctx.body.location ? await resolvePlace(ctx.body.location, ctx.user.id) : null;
    await db.query(
      `UPDATE community_posts SET caption=$1, place_id=COALESCE($2, place_id), updated_at=now() WHERE id=$3`, [caption, placeId, id]);
    const [post] = await fetchPosts(ctx.user.id, 'cp.id=$1', [id], { limit: 1 });
    return { post };
  });

  router.del('/api/posts/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const imgs = (await db.query(
      `SELECT pi.image_url FROM community_posts cp JOIN post_images pi ON pi.post_id=cp.id WHERE cp.id=$1 AND cp.user_id=$2`, [id, ctx.user.id])).rows;
    const r = await db.query('DELETE FROM community_posts WHERE id=$1 AND user_id=$2', [id, ctx.user.id]);
    if (!r.rowCount) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
    imgs.forEach(i => removeImage(i.image_url));
    return { deleted: true };
  });

  router.post('/api/posts/:id/like', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const [post] = await fetchPosts(ctx.user.id, 'cp.id=$1', [id], { limit: 1 });
    if (!post) throw new HttpError(404, 'We could not find that post.', 'NOT_FOUND');
    const del = await db.query('DELETE FROM post_likes WHERE post_id=$1 AND user_id=$2', [id, ctx.user.id]);
    let liked = false;
    if (!del.rowCount) { await db.query('INSERT INTO post_likes (post_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, ctx.user.id]); liked = true; }
    const likes = (await db.query('SELECT count(*)::int AS n FROM post_likes WHERE post_id=$1', [id])).rows[0].n;
    return { liked, likes };
  });
};
