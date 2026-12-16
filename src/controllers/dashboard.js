'use strict';
// One call that feeds the personalised dashboard.
const db = require('../config/db');
const { requireAuth, ageFrom } = require('../middleware/auth');
const { dateOnly, publicUser } = require('../lib/shape');
const { fetchPosts } = require('../lib/queries');

module.exports = function register(router) {
  router.get('/api/dashboard', requireAuth, async ctx => {
    const me = ctx.user.id;
    const trips = (await db.query(
      `SELECT t.id, t.title, t.status, t.start_date, t.end_date, t.travellers, t.route_summary,
              (SELECT count(*) FROM trip_places tp WHERE tp.trip_id=t.id)::int AS place_count,
              (SELECT json_agg(json_build_object('name', td.name, 'slug', dd.slug) ORDER BY td.position)
                 FROM trip_destinations td LEFT JOIN destinations dd ON dd.id=td.destination_id WHERE td.trip_id=t.id) AS destinations
         FROM trips t WHERE t.user_id=$1 AND t.end_date >= CURRENT_DATE ORDER BY t.start_date LIMIT 3`, [me])).rows
      .map(t => ({
        id: t.id, title: t.title, status: t.status, start_date: dateOnly(t.start_date), end_date: dateOnly(t.end_date),
        travellers: t.travellers, place_count: t.place_count, destinations: t.destinations || [],
        distance_m: t.route_summary ? t.route_summary.total_distance_m : null, basis: t.route_summary ? t.route_summary.basis : null
      }));

    const recent = (await db.query(
      `SELECT rv.kind, rv.viewed_at,
              COALESCE(d.slug, dd.slug) AS slug, COALESCE(d.name, p.name) AS name, p.id AS place_id,
              COALESCE(d.category, dd.category) AS category, COALESCE(d.state, dd.name) AS subtitle
         FROM recent_views rv
         LEFT JOIN destinations d ON rv.kind='destination' AND d.id=rv.ref_id
         LEFT JOIN places p ON rv.kind='place' AND p.id=rv.ref_id
         LEFT JOIN destinations dd ON dd.id=p.destination_id
        WHERE rv.user_id=$1 ORDER BY rv.viewed_at DESC LIMIT 6`, [me])).rows;

    const saved = (await db.query(
      `SELECT p.id, p.name, p.category, d.slug AS dest_slug, d.name AS dest_name
         FROM wishlist w JOIN places p ON p.id=w.place_id LEFT JOIN destinations d ON d.id=p.destination_id
        WHERE w.user_id=$1 ORDER BY w.saved_at DESC LIMIT 4`, [me])).rows;
    const savedCount = (await db.query('SELECT count(*)::int AS n FROM wishlist WHERE user_id=$1', [me])).rows[0].n;

    const posts = await fetchPosts(me, 'TRUE', [], { limit: 12 });
    const inspiration = posts.slice().sort((a, b) => b.likes - a.likes)[0] || null;

    const age = ageFrom(ctx.user.date_of_birth);
    const active = (await db.query(`SELECT count(*)::int AS n FROM companion_searches WHERE user_id=$1 AND status='active'`, [me])).rows[0].n;
    const incoming = (await db.query(
      `SELECT count(*)::int AS n FROM connections c JOIN users u ON u.id=c.sender_id AND NOT u.is_suspended
        WHERE c.receiver_id=$1 AND c.status='pending'`, [me])).rows[0].n;
    const newMatches = (await db.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND type='match' AND NOT is_read`, [me])).rows[0].n;
    const notes = (await db.query(
      `SELECT id, type, message, link, is_read, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT 4`, [me])).rows;

    return {
      user: { username: ctx.user.username, age, profile_complete: !!ctx.user.date_of_birth },
      upcoming_trips: trips,
      recent_places: recent,
      saved: { places: saved, total: savedCount },
      inspiration,
      companions: { eligible: age !== null && age >= 18, active_searches: active, requests_waiting: incoming, new_matches: newMatches },
      notifications: notes
    };
  });
};
