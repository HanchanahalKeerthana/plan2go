'use strict';
// Destinations, places, location search and the private wishlist (SRS FR-5, 6, 11, 12).
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { loadUser, requireAuth } = require('../middleware/auth');
const { PLACE_COLS, shapePlace, fetchPosts, recordView } = require('../lib/queries');
const routing = require('../services/routing');

const DEST_CATEGORIES = ['mountains', 'beaches', 'forests', 'deserts', 'heritage', 'city'];

module.exports = function register(router) {
  // ---- destinations (public to browse)
  router.get('/api/destinations', async ctx => {
    const where = [], params = [];
    if (ctx.query.category && DEST_CATEGORIES.includes(ctx.query.category)) { params.push(ctx.query.category); where.push(`d.category=$${params.length}`); }
    const q = v.str(ctx.query.q, 60);
    if (q) { params.push('%' + q + '%'); where.push(`(d.name ILIKE $${params.length} OR d.state ILIKE $${params.length})`); }
    const { rows } = await db.query(
      `SELECT d.id, d.slug, d.name, d.state, d.country, d.category, d.description, d.lat, d.lng,
              (SELECT count(*) FROM places p WHERE p.destination_id=d.id)::int AS place_count,
              (SELECT count(*) FROM community_posts cp JOIN places p ON p.id=cp.place_id WHERE p.destination_id=d.id)::int AS post_count
         FROM destinations d ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.name`, params);
    return { destinations: rows, categories: DEST_CATEGORIES };
  });

  router.get('/api/destinations/:slug', async ctx => {
    const user = await loadUser(ctx);
    const d = (await db.query('SELECT id, slug, name, state, country, category, description, lat, lng FROM destinations WHERE slug=$1', [ctx.params.slug])).rows[0];
    if (!d) throw new HttpError(404, 'We could not find that destination.', 'NOT_FOUND');
    const places = (await db.query(
      `SELECT ${PLACE_COLS},
              (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count,
              EXISTS (SELECT 1 FROM wishlist w WHERE w.place_id=p.id AND w.user_id=$2) AS wished
         FROM places p LEFT JOIN destinations d ON d.id=p.destination_id WHERE p.destination_id=$1 ORDER BY p.is_seed DESC, p.name`,
      [d.id, user ? user.id : 0])).rows.map(r => shapePlace(r, r.wished));
    const posts = await fetchPosts(user && user.id, 'pl.destination_id=$1', [d.id], { limit: 9 });
    if (user) await recordView(user.id, 'destination', d.id);
    return { destination: d, places, posts };
  });

  // ---- places
  router.get('/api/places', async ctx => {
    const user = await loadUser(ctx);
    const where = [], params = [user ? user.id : 0];
    const q = v.str(ctx.query.q, 60);
    if (q) { params.push('%' + q + '%'); where.push(`(p.name ILIKE $${params.length} OR p.description ILIKE $${params.length} OR d.name ILIKE $${params.length})`); }
    if (ctx.query.category) { params.push(v.str(ctx.query.category, 20)); where.push(`p.category=$${params.length}`); }
    if (ctx.query.destination_id) { params.push(v.id(ctx.query.destination_id)); where.push(`p.destination_id=$${params.length}`); }
    if (ctx.query.community === '1') where.push('EXISTS (SELECT 1 FROM community_posts cp WHERE cp.place_id=p.id)');
    const limit = Math.min(Math.max(parseInt(ctx.query.limit, 10) || 30, 1), 100);
    const offset = Math.max(parseInt(ctx.query.offset, 10) || 0, 0);
    params.push(limit, offset);
    const { rows } = await db.query(
      `SELECT ${PLACE_COLS},
              (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count,
              EXISTS (SELECT 1 FROM wishlist w WHERE w.place_id=p.id AND w.user_id=$1) AS wished
         FROM places p LEFT JOIN destinations d ON d.id=p.destination_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) DESC, p.is_seed DESC, p.name
        LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    const cats = (await db.query('SELECT DISTINCT category FROM places ORDER BY category')).rows.map(r => r.category);
    return { places: rows.map(r => shapePlace(r, r.wished)), categories: cats };
  });

  router.get('/api/places/:id', async ctx => {
    const user = await loadUser(ctx);
    const id = v.id(ctx.params.id);
    const r = (await db.query(
      `SELECT ${PLACE_COLS}, (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count,
              EXISTS (SELECT 1 FROM wishlist w WHERE w.place_id=p.id AND w.user_id=$2) AS wished
         FROM places p LEFT JOIN destinations d ON d.id=p.destination_id WHERE p.id=$1`, [id, user ? user.id : 0])).rows[0];
    if (!r) throw new HttpError(404, 'We could not find that place.', 'NOT_FOUND');
    const nearby = (await db.query(
      `SELECT ${PLACE_COLS} FROM places p LEFT JOIN destinations d ON d.id=p.destination_id
        WHERE p.destination_id IS NOT DISTINCT FROM $2 AND p.id<>$1 ORDER BY p.name LIMIT 4`, [id, r.dest_id])).rows.map(x => shapePlace(x));
    const posts = await fetchPosts(user && user.id, 'cp.place_id=$1', [id], { limit: 12 });
    if (user) await recordView(user.id, 'place', id);
    return { place: shapePlace(r, r.wished), posts, nearby };
  });

  // ---- location search: local destinations/places first, online geocoder only when needed
  router.get('/api/locations/search', async ctx => {
    const q = v.str(ctx.query.q, 80);
    if (q.length < 2) return { results: [], online: { source: 'none' } };
    const like = '%' + q + '%';
    const dest = (await db.query(
      `SELECT id, slug, name, state, lat, lng FROM destinations WHERE name ILIKE $1 OR state ILIKE $1 ORDER BY (name ILIKE $2) DESC, name LIMIT 6`, [like, q + '%'])).rows;
    const pl = (await db.query(
      `SELECT p.id, p.name, p.lat, p.lng, d.name AS dest_name FROM places p LEFT JOIN destinations d ON d.id=p.destination_id
        WHERE p.name ILIKE $1 ORDER BY (p.name ILIKE $2) DESC, p.name LIMIT 6`, [like, q + '%'])).rows;
    const results = [
      ...dest.map(d => ({ kind: 'destination', id: d.id, slug: d.slug, name: d.name, subtitle: d.state || '', lat: d.lat, lng: d.lng, source: 'local' })),
      ...pl.map(p => ({ kind: 'place', id: p.id, name: p.name, subtitle: p.dest_name || '', lat: p.lat, lng: p.lng, source: 'local' }))
    ];
    let online = { source: 'none' };
    if (results.length < 3 && q.length >= 3 && ctx.query.online !== '0') {
      const g = await routing.geocode(q);
      online = { source: g.source, reason: g.reason, message: g.message };
      for (const r of g.results) {
        results.push({ kind: 'geocoded', name: r.name || r.label, subtitle: r.label, lat: r.lat, lng: r.lng, source: 'geocoded' });
      }
    }
    return { results, online };
  });

  // ---- wishlist (private)
  router.get('/api/wishlist', requireAuth, async ctx => {
    const { rows } = await db.query(
      `SELECT ${PLACE_COLS}, w.saved_at, (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count
         FROM wishlist w JOIN places p ON p.id=w.place_id LEFT JOIN destinations d ON d.id=p.destination_id
        WHERE w.user_id=$1 ORDER BY w.saved_at DESC`, [ctx.user.id]);
    return { places: rows.map(r => Object.assign(shapePlace(r, true), { saved_at: r.saved_at })) };
  });

  router.post('/api/wishlist', requireAuth, async ctx => {
    const placeId = v.id(ctx.body.place_id, 'place');
    const exists = await db.query('SELECT 1 FROM places WHERE id=$1', [placeId]);
    if (!exists.rowCount) throw new HttpError(404, 'We could not find that place.', 'NOT_FOUND');
    const r = await db.query('INSERT INTO wishlist (user_id, place_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [ctx.user.id, placeId]);
    return { saved: true, already: r.rowCount === 0 };
  });

  router.del('/api/wishlist/:place_id', requireAuth, async ctx => {
    await db.query('DELETE FROM wishlist WHERE user_id=$1 AND place_id=$2', [ctx.user.id, v.id(ctx.params.place_id)]);
    return { saved: false };
  });
};
