'use strict';
// Shared SQL fragments and row shapers (all queries are parameterised).
const db = require('../config/db');
const { dateOnly } = require('./shape');

const PLACE_COLS = `p.id, p.name, p.category, p.description, p.address, p.lat, p.lng,
  p.entry_fee::float AS entry_fee, p.visit_hours::float AS visit_hours, p.is_seed,
  d.id AS dest_id, d.slug AS dest_slug, d.name AS dest_name, d.state AS dest_state, d.category AS dest_category`;

function shapePlace(r, wished) {
  return {
    id: r.id, name: r.name, category: r.category, description: r.description, address: r.address,
    lat: r.lat, lng: r.lng, entry_fee: r.entry_fee, visit_hours: r.visit_hours, is_seed: r.is_seed,
    destination: r.dest_id ? { id: r.dest_id, slug: r.dest_slug, name: r.dest_name, state: r.dest_state, category: r.dest_category } : null,
    community_posts: r.post_count !== undefined ? Number(r.post_count) : undefined,
    in_wishlist: wished === undefined ? undefined : !!wished
  };
}

/** Posts visible to `viewerId`, hiding anyone the viewer blocked or who blocked the viewer. */
async function fetchPosts(viewerId, where = 'TRUE', params = [], { limit = 20, offset = 0 } = {}) {
  const p = params.slice();
  p.push(viewerId || 0);
  const v = '$' + p.length;
  p.push(limit); const lim = '$' + p.length;
  p.push(offset); const off = '$' + p.length;
  const { rows } = await db.query(
    `SELECT cp.id, cp.caption, cp.created_at, cp.is_seed, cp.user_id,
            u.username, pr.profile_photo,
            pl.id AS place_id, pl.name AS place_name, d.slug AS dest_slug, d.name AS dest_name, pl.lat, pl.lng,
            COALESCE((SELECT json_agg(pi.image_url ORDER BY pi.position, pi.id) FROM post_images pi WHERE pi.post_id=cp.id), '[]') AS images,
            (SELECT count(*) FROM post_likes l WHERE l.post_id=cp.id)::int AS likes,
            EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id=cp.id AND l.user_id=${v}) AS liked
       FROM community_posts cp
       JOIN users u ON u.id=cp.user_id AND NOT u.is_suspended
       LEFT JOIN profiles pr ON pr.user_id=u.id
       JOIN places pl ON pl.id=cp.place_id
       LEFT JOIN destinations d ON d.id=pl.destination_id
      WHERE (${where})
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=${v} AND b.blocked_id=cp.user_id) OR (b.blocker_id=cp.user_id AND b.blocked_id=${v}))
      ORDER BY cp.created_at DESC, cp.id DESC
      LIMIT ${lim} OFFSET ${off}`, p);
  return rows.map(r => ({
    id: r.id, caption: r.caption, created_at: r.created_at, is_seed: r.is_seed,
    images: r.images,
    place: { id: r.place_id, name: r.place_name, lat: r.lat, lng: r.lng, destination: r.dest_slug ? { slug: r.dest_slug, name: r.dest_name } : null },
    author: { id: r.user_id, username: r.username, photo: r.profile_photo },
    likes: r.likes, liked: r.liked, mine: viewerId ? r.user_id === viewerId : false
  }));
}

async function recordView(userId, kind, refId) {
  if (!userId) return;
  await db.query(
    `INSERT INTO recent_views (user_id, kind, ref_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, kind, ref_id) DO UPDATE SET viewed_at=now()`, [userId, kind, refId]);
}

module.exports = { PLACE_COLS, shapePlace, fetchPosts, recordView, dateOnly };
