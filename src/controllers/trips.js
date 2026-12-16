'use strict';
// Trip planning, itinerary editing and route recalculation (SRS FR-4 to FR-10, FR-21).
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAuth } = require('../middleware/auth');
const { PLACE_COLS, shapePlace, dateOnly } = require('../lib/queries');
const { distanceToPathKm, simplifyLine, haversineKm } = require('../lib/geo');
const engine = require('../services/tripEngine');
const routing = require('../services/routing');

const MAX_DAYS = 60, MAX_PLACES = 60, MAX_DESTS = 6;

// ------------------------------------------------------------------ input
function parseTrip(b) {
  const errors = {};
  const startName = v.str(b.start && b.start.name, 120);
  let start = null;
  try { start = Object.assign({ name: startName }, v.coords(b.start && b.start.lat, b.start && b.start.lng, 'Starting location')); }
  catch { errors.start = 'Choose a starting location from the suggestions.'; }
  if (!startName) errors.start = 'Choose a starting location from the suggestions.';

  const dests = [];
  const rawDests = Array.isArray(b.destinations) ? b.destinations.slice(0, MAX_DESTS) : [];
  for (const d of rawDests) {
    try {
      const c = v.coords(d.lat, d.lng, 'Destination');
      const name = v.str(d.name, 120);
      if (!name) throw new Error('name');
      dests.push(Object.assign({ name, destination_id: d.destination_id ? Number(d.destination_id) || null : null }, c));
    } catch { errors.destinations = 'Choose each destination from the suggestions.'; }
  }
  if (!dests.length) errors.destinations = 'Add at least one destination.';

  const s = v.parseDate(b.start_date), e = v.parseDate(b.end_date);
  if (!s) errors.start_date = 'Enter a valid start date.';
  if (!e) errors.end_date = 'Enter a valid end date.';
  if (s && e && e < s) errors.end_date = 'The end date cannot be before the start date.';
  else if (s && e && v.daysBetween(s, e) + 1 > MAX_DAYS) errors.end_date = `Trips can be up to ${MAX_DAYS} days long.`;

  let travellers, budget;
  try { travellers = v.num(b.travellers, 'Number of travellers', { min: 1, max: 50, int: true }); }
  catch { errors.travellers = 'Enter at least 1 traveller (whole number).'; }
  try { budget = v.num(b.budget, 'Budget', { min: 1, max: 100000000 }); }
  catch { errors.budget = 'Enter a budget greater than 0.'; }

  if (Object.keys(errors).length) throw bad('Please fix the highlighted fields.', 'VALIDATION', { errors });
  const title = v.str(b.title, 100) || `Trip to ${dests[0].name}`;
  return { title, start, destinations: dests, start_date: b.start_date, end_date: b.end_date, travellers, budget };
}

// ------------------------------------------------------------------ loading
async function ownedTrip(id, userId, client = db) {
  const t = (await client.query('SELECT * FROM trips WHERE id=$1 AND user_id=$2', [id, userId])).rows[0];
  if (!t) throw new HttpError(404, 'We could not find that trip.', 'NOT_FOUND');
  t.start_date = dateOnly(t.start_date); t.end_date = dateOnly(t.end_date);
  return t;
}
async function tripDestinations(tripId, client = db) {
  return (await client.query('SELECT destination_id, name, lat, lng, position FROM trip_destinations WHERE trip_id=$1 ORDER BY position', [tripId])).rows;
}
async function tripPlaces(tripId, client = db) {
  const { rows } = await client.query(
    `SELECT ${PLACE_COLS}, tp.visit_day, tp.sequence_no
       FROM trip_places tp JOIN places p ON p.id=tp.place_id LEFT JOIN destinations d ON d.id=p.destination_id
      WHERE tp.trip_id=$1 ORDER BY tp.visit_day, tp.sequence_no`, [tripId]);
  return rows.map(r => Object.assign(shapePlace(r), { visit_day: r.visit_day, sequence_no: r.sequence_no, lat: r.lat, lng: r.lng, visit_hours: r.visit_hours, entry_fee: r.entry_fee }));
}
async function placesByIds(ids) {
  if (!ids.length) return [];
  const { rows } = await db.query(
    `SELECT ${PLACE_COLS} FROM places p LEFT JOIN destinations d ON d.id=p.destination_id WHERE p.id = ANY($1::int[])`, [ids]);
  return rows.map(r => Object.assign(shapePlace(r), { lat: r.lat, lng: r.lng, visit_hours: r.visit_hours, entry_fee: r.entry_fee }));
}

function cleanIds(arr, max = MAX_PLACES) {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, max);
}

/** Throws 409 FAR_PLACE if any of `places` is far from the trip route and not acknowledged. */
function checkFar(start, dests, places, ackIds) {
  const far = engine.farPlaces(start, dests, places).filter(f => !ackIds.includes(f.id));
  if (far.length) {
    throw new HttpError(409, `${far.map(f => f.name).join(', ')} ${far.length > 1 ? 'are' : 'is'} far from your route. Confirm to add anyway.`, 'FAR_PLACE', { far, far_km: engine.FAR_KM });
  }
}

// ------------------------------------------------------------------ route + estimate
/** Recomputes the route (cached when possible), per-day figures and the estimate, and stores them on the trip. */
async function recalc(tripId, userId, { refresh = false } = {}) {
  const trip = await ownedTrip(tripId, userId);
  const dests = await tripDestinations(tripId);
  const places = await tripPlaces(tripId);
  const days = engine.tripDays(trip.start_date, trip.end_date);
  const start = { name: trip.start_location, lat: trip.start_lat, lng: trip.start_lng };
  const wp = engine.buildWaypoints(start, dests, places);
  const route = await routing.route(wp.points, { refresh });
  const isRoad = route.source !== 'estimate';
  const bd = engine.dayBreakdown(trip.start_location, wp.stops, route, days);
  const est = engine.estimate({
    distance_m: route.distance_m, travellers: trip.travellers, days, budget: Number(trip.budget),
    places, distanceBasis: isRoad ? 'road' : 'straight-line'
  });
  const summary = {
    basis: isRoad ? 'road' : 'straight-line',
    source: route.source, reason: route.reason || null, message: route.message || null,
    total_distance_m: Math.round(route.distance_m || 0),
    total_duration_s: route.duration_s === null ? null : Math.round(route.duration_s || 0),
    legs: bd.legs, day_distances: bd.perDay, computed_at: new Date().toISOString()
  };
  await db.query('UPDATE trips SET route_key=$1, route_summary=$2, estimate=$3, updated_at=now() WHERE id=$4',
    [route.key || null, JSON.stringify(summary), JSON.stringify(est), tripId]);
}

async function tripResponse(tripId, userId) {
  const trip = await ownedTrip(tripId, userId);
  const dests = await tripDestinations(tripId);
  const places = await tripPlaces(tripId);
  const nDays = engine.tripDays(trip.start_date, trip.end_date);
  const summary = trip.route_summary || {};
  const start = { name: trip.start_location, lat: trip.start_lat, lng: trip.start_lng };

  const days = [];
  for (let d = 1; d <= nDays; d++) {
    const date = new Date(trip.start_date + 'T00:00:00Z'); date.setUTCDate(date.getUTCDate() + d - 1);
    const figures = (summary.day_distances || []).find(x => x.day === d) || {};
    days.push({
      day: d, date: date.toISOString().slice(0, 10),
      places: places.filter(p => p.visit_day === d),
      distance_m: figures.distance_m || 0, duration_s: figures.duration_s === undefined ? null : figures.duration_s
    });
  }

  const wp = engine.buildWaypoints(start, dests, places);
  let geometry = await routing.cachedGeometry(trip.route_key);
  if (!geometry) geometry = wp.points.map(p => [p.lng, p.lat]);
  geometry = simplifyLine(geometry, 600);

  const warnings = [];
  const est = trip.estimate || null;
  if (est && est.budget_status === 'over') warnings.push({ type: 'budget', message: `Travel and activity costs are about ₹${est.over_by.toLocaleString('en-IN')} over your budget. You can still save this trip.` });
  if (summary.basis === 'straight-line') warnings.push({ type: 'route', message: summary.message || 'Road distances are not available right now. Showing straight-line estimates.' });
  const withoutPlaces = dests.filter(d => !places.some(p => haversineKm(p, d) <= engine.NEARBY_KM));
  if (places.length && withoutPlaces.length) warnings.push({ type: 'places', message: `No places selected near ${withoutPlaces.map(d => d.name).join(', ')}, so it is not part of the route yet.` });
  if (!places.length) warnings.push({ type: 'places', message: 'Add places to build a day-by-day itinerary. The route currently goes straight to your destinations.' });

  return {
    trip: {
      id: trip.id, title: trip.title, status: trip.status, start, destinations: dests,
      start_date: trip.start_date, end_date: trip.end_date, days_count: nDays,
      travellers: trip.travellers, budget: Number(trip.budget), updated_at: trip.updated_at
    },
    days,
    stops: wp.stops,
    route: {
      basis: summary.basis || null, source: summary.source || null, message: summary.message || null,
      total_distance_m: summary.total_distance_m || 0, total_duration_s: summary.total_duration_s === undefined ? null : summary.total_duration_s,
      legs: summary.legs || [], geometry
    },
    estimate: est,
    warnings
  };
}

async function replacePlaces(tripId, rows, client) {
  await client.query('DELETE FROM trip_places WHERE trip_id=$1', [tripId]);
  for (const r of rows) {
    await client.query('INSERT INTO trip_places (trip_id, place_id, visit_day, sequence_no) VALUES ($1,$2,$3,$4)', [tripId, r.place_id, r.visit_day, r.sequence_no]);
  }
}
async function replaceDestinations(tripId, dests, client) {
  await client.query('DELETE FROM trip_destinations WHERE trip_id=$1', [tripId]);
  let i = 0;
  for (const d of dests) {
    await client.query('INSERT INTO trip_destinations (trip_id, destination_id, name, lat, lng, position) VALUES ($1,$2,$3,$4,$5,$6)',
      [tripId, d.destination_id || null, d.name, d.lat, d.lng, ++i]);
  }
}
const renumber = rows => {
  const byDay = new Map();
  rows.sort((a, b) => a.visit_day - b.visit_day || a.sequence_no - b.sequence_no).forEach(r => {
    byDay.set(r.visit_day, (byDay.get(r.visit_day) || 0) + 1);
    r.sequence_no = byDay.get(r.visit_day);
  });
  return rows;
};

async function inTransaction(fn) {
  const client = await db.getPool().connect();
  try { await client.query('BEGIN'); const out = await fn(client); await client.query('COMMIT'); return out; }
  catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}

// ------------------------------------------------------------------ routes
module.exports = function register(router) {
  router.get('/api/trips', requireAuth, async ctx => {
    const { rows } = await db.query(
      `SELECT t.id, t.title, t.status, t.start_date, t.end_date, t.travellers, t.budget::float AS budget, t.start_location,
              t.route_summary, t.estimate,
              (SELECT count(*) FROM trip_places tp WHERE tp.trip_id=t.id)::int AS place_count,
              (SELECT json_agg(json_build_object('name', td.name, 'slug', dd.slug) ORDER BY td.position)
                 FROM trip_destinations td LEFT JOIN destinations dd ON dd.id=td.destination_id WHERE td.trip_id=t.id) AS destinations
         FROM trips t WHERE t.user_id=$1 ORDER BY t.start_date DESC, t.id DESC`, [ctx.user.id]);
    return {
      trips: rows.map(t => ({
        id: t.id, title: t.title, status: t.status, start_date: dateOnly(t.start_date), end_date: dateOnly(t.end_date),
        travellers: t.travellers, budget: t.budget, start_location: t.start_location, place_count: t.place_count,
        destinations: t.destinations || [],
        distance_m: t.route_summary ? t.route_summary.total_distance_m : null,
        basis: t.route_summary ? t.route_summary.basis : null,
        estimate_total: t.estimate ? t.estimate.total : null,
        budget_status: t.estimate ? t.estimate.budget_status : null
      }))
    };
  });

  // Places worth considering for a route: near the destinations, community-shared, and the user's wishlist (near and far).
  router.post('/api/trips/suggest', requireAuth, async ctx => {
    const dests = (Array.isArray(ctx.body.destinations) ? ctx.body.destinations : []).slice(0, MAX_DESTS).map(d => v.coords(d.lat, d.lng, 'Destination'));
    if (!dests.length) throw bad('Add a destination first.', 'VALIDATION');
    const startRaw = ctx.body.start;
    const path = (startRaw ? [v.coords(startRaw.lat, startRaw.lng, 'Start')] : []).concat(dests);

    const boxes = dests.map((d, i) => `(p.lat BETWEEN $${i * 2 + 2} - 0.6 AND $${i * 2 + 2} + 0.6 AND p.lng BETWEEN $${i * 2 + 3} - 0.7 AND $${i * 2 + 3} + 0.7)`);
    const params = [ctx.user.id];
    dests.forEach(d => params.push(d.lat, d.lng));
    const near = (await db.query(
      `SELECT ${PLACE_COLS}, (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count,
              EXISTS (SELECT 1 FROM wishlist w WHERE w.place_id=p.id AND w.user_id=$1) AS wished
         FROM places p LEFT JOIN destinations d ON d.id=p.destination_id
        WHERE ${boxes.join(' OR ')} ORDER BY p.name LIMIT 150`, params)).rows
      .map(r => Object.assign(shapePlace(r, r.wished), { distance_km: Math.round(Math.min(...dests.map(d => distanceToPathKm(r, [d])))) }))
      .filter(p => p.distance_km <= engine.NEARBY_KM);

    const wl = (await db.query(
      `SELECT ${PLACE_COLS}, (SELECT count(*) FROM community_posts cp WHERE cp.place_id=p.id) AS post_count
         FROM wishlist w JOIN places p ON p.id=w.place_id LEFT JOIN destinations d ON d.id=p.destination_id WHERE w.user_id=$1`, [ctx.user.id])).rows
      .map(r => Object.assign(shapePlace(r, true), { distance_km: Math.round(distanceToPathKm(r, path)) }));
    const nearIds = new Set(near.map(p => p.id));
    const wishlistNear = wl.filter(p => p.distance_km <= engine.FAR_KM);
    const wishlistFar = wl.filter(p => p.distance_km > engine.FAR_KM);

    return {
      nearby: near,
      community: near.filter(p => p.community_posts > 0),
      wishlist_near: wishlistNear,
      wishlist_far: wishlistFar,
      wishlist_near_ids_in_nearby: wishlistNear.filter(p => nearIds.has(p.id)).map(p => p.id),
      far_km: engine.FAR_KM
    };
  });

  router.post('/api/trips', requireAuth, async ctx => {
    const input = parseTrip(ctx.body);
    const placeIds = cleanIds(ctx.body.place_ids);
    const places = await placesByIds(placeIds);
    if (places.length !== placeIds.length) throw bad('One of the selected places no longer exists.', 'VALIDATION');
    checkFar(input.start, input.destinations, places, cleanIds(ctx.body.ack_far_place_ids));

    const days = engine.tripDays(input.start_date, input.end_date);
    const itinerary = engine.generateItinerary({ destinations: input.destinations, places, days });
    const tripId = await inTransaction(async client => {
      const t = (await client.query(
        `INSERT INTO trips (user_id,title,start_location,start_lat,start_lng,start_date,end_date,travellers,budget)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [ctx.user.id, input.title, input.start.name, input.start.lat, input.start.lng, input.start_date, input.end_date, input.travellers, input.budget])).rows[0];
      await replaceDestinations(t.id, input.destinations, client);
      await replacePlaces(t.id, itinerary, client);
      return t.id;
    });
    await recalc(tripId, ctx.user.id);
    return ctx.json(201, await tripResponse(tripId, ctx.user.id));
  });

  router.get('/api/trips/:id', requireAuth, async ctx => tripResponse(v.id(ctx.params.id), ctx.user.id));

  // Edit trip details. Changing the route or dates rebuilds the day-wise itinerary from the places already chosen.
  router.put('/api/trips/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const old = await ownedTrip(id, ctx.user.id);
    const input = parseTrip(ctx.body);
    const oldDests = await tripDestinations(id);
    const sameRoute = old.start_lat === input.start.lat && old.start_lng === input.start.lng &&
      old.start_date === input.start_date && old.end_date === input.end_date &&
      oldDests.length === input.destinations.length &&
      oldDests.every((d, i) => d.lat === input.destinations[i].lat && d.lng === input.destinations[i].lng);
    const current = await tripPlaces(id);
    if (!sameRoute) checkFar(input.start, input.destinations, current, cleanIds(ctx.body.ack_far_place_ids));

    await inTransaction(async client => {
      await client.query(
        `UPDATE trips SET title=$1,start_location=$2,start_lat=$3,start_lng=$4,start_date=$5,end_date=$6,travellers=$7,budget=$8,updated_at=now() WHERE id=$9`,
        [input.title, input.start.name, input.start.lat, input.start.lng, input.start_date, input.end_date, input.travellers, input.budget, id]);
      if (!sameRoute) {
        await replaceDestinations(id, input.destinations, client);
        const days = engine.tripDays(input.start_date, input.end_date);
        await replacePlaces(id, engine.generateItinerary({ destinations: input.destinations, places: current, days }), client);
      }
    });
    await recalc(id, ctx.user.id);
    return tripResponse(id, ctx.user.id);
  });

  // Replace the whole itinerary (reorder / move between days / remove). Also accepts { auto_arrange: true }.
  router.put('/api/trips/:id/places', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const trip = await ownedTrip(id, ctx.user.id);
    const dests = await tripDestinations(id);
    const nDays = engine.tripDays(trip.start_date, trip.end_date);
    const start = { lat: trip.start_lat, lng: trip.start_lng };
    const existing = await tripPlaces(id);
    const existingIds = new Set(existing.map(p => p.id));

    let rows;
    if (ctx.body.auto_arrange) {
      const ids = cleanIds(ctx.body.place_ids || existing.map(p => p.id));
      const places = await placesByIds(ids);
      if (places.length !== ids.length) throw bad('One of the selected places no longer exists.', 'VALIDATION');
      checkFar(start, dests, places.filter(p => !existingIds.has(p.id)), cleanIds(ctx.body.ack_far_place_ids));
      rows = engine.generateItinerary({ destinations: dests, places, days: nDays });
    } else {
      const list = Array.isArray(ctx.body.places) ? ctx.body.places.slice(0, MAX_PLACES) : [];
      rows = list.map(p => ({
        place_id: v.id(p.place_id, 'place'),
        visit_day: v.num(p.visit_day, 'Day', { min: 1, max: nDays, int: true }),
        sequence_no: v.num(p.sequence_no === undefined ? 1 : p.sequence_no, 'Order', { min: 1, max: 1000, int: true })
      }));
      if (new Set(rows.map(r => r.place_id)).size !== rows.length) throw bad('A place can only appear once in a trip.', 'VALIDATION');
      const places = await placesByIds(rows.map(r => r.place_id));
      if (places.length !== rows.length) throw bad('One of the selected places no longer exists.', 'VALIDATION');
      checkFar(start, dests, places.filter(p => !existingIds.has(p.id)), cleanIds(ctx.body.ack_far_place_ids));
      renumber(rows);
    }
    await inTransaction(client => replacePlaces(id, rows, client));
    await recalc(id, ctx.user.id);
    return tripResponse(id, ctx.user.id);
  });

  // Add one place. It joins the day of the nearest existing stop (or the day you give).
  router.post('/api/trips/:id/places', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const trip = await ownedTrip(id, ctx.user.id);
    const dests = await tripDestinations(id);
    const nDays = engine.tripDays(trip.start_date, trip.end_date);
    const [place] = await placesByIds([v.id(ctx.body.place_id, 'place')]);
    if (!place) throw new HttpError(404, 'We could not find that place.', 'NOT_FOUND');
    const existing = await tripPlaces(id);
    if (existing.some(p => p.id === place.id)) throw new HttpError(409, 'That place is already in this trip.', 'DUPLICATE');
    checkFar({ lat: trip.start_lat, lng: trip.start_lng }, dests, [place], cleanIds(ctx.body.ack_far_place_ids || (ctx.body.ack_far ? [place.id] : [])));

    let day = ctx.body.visit_day ? v.num(ctx.body.visit_day, 'Day', { min: 1, max: nDays, int: true }) : 1;
    if (!ctx.body.visit_day && existing.length) {
      let best = Infinity;
      for (const p of existing) { const km = distanceToPathKm(place, [p]); if (km < best) { best = km; day = p.visit_day; } }
    }
    const seq = existing.filter(p => p.visit_day === day).length + 1;
    await db.query('INSERT INTO trip_places (trip_id, place_id, visit_day, sequence_no) VALUES ($1,$2,$3,$4)', [id, place.id, day, seq]);
    await recalc(id, ctx.user.id);
    return ctx.json(201, await tripResponse(id, ctx.user.id));
  });

  router.del('/api/trips/:id/places/:place_id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    await ownedTrip(id, ctx.user.id);
    await db.query('DELETE FROM trip_places WHERE trip_id=$1 AND place_id=$2', [id, v.id(ctx.params.place_id)]);
    const rows = renumber((await tripPlaces(id)).map(p => ({ place_id: p.id, visit_day: p.visit_day, sequence_no: p.sequence_no })));
    await inTransaction(client => replacePlaces(id, rows, client));
    await recalc(id, ctx.user.id);
    return tripResponse(id, ctx.user.id);
  });

  router.post('/api/trips/:id/recalculate', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    await ownedTrip(id, ctx.user.id);
    await recalc(id, ctx.user.id, { refresh: !!ctx.body.refresh });
    return tripResponse(id, ctx.user.id);
  });

  router.post('/api/trips/:id/save', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    await ownedTrip(id, ctx.user.id);
    const status = ctx.body.status === 'draft' ? 'draft' : 'saved';
    await db.query('UPDATE trips SET status=$1, updated_at=now() WHERE id=$2', [status, id]);
    return { status };
  });

  router.del('/api/trips/:id', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    await ownedTrip(id, ctx.user.id);
    await db.query('DELETE FROM trips WHERE id=$1', [id]);
    return { deleted: true };
  });
};
