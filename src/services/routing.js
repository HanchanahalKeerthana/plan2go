'use strict';
// Routing service: caching, free-plan quota protection and honest fallbacks around the provider.
//   - Every successful geocode / route result is cached in PostgreSQL, so repeats cost no API calls.
//   - A daily counter (api_usage) and a per-minute limiter keep usage inside the free plan.
//   - When the provider cannot answer, route() returns source:'estimate' with straight-line figures that
//     are labelled as such. Duration is never guessed (null), and road distance is never invented.
const crypto = require('crypto');
const db = require('../config/db');
const env = require('../config/env');
const provider = require('../integrations/routing/provider');
const { haversineKm } = require('../lib/geo');

const minuteWindow = [];   // timestamps of provider calls in the last minute (per process)

function underMinuteLimit() {
  const now = Date.now();
  while (minuteWindow.length && now - minuteWindow[0] > 60000) minuteWindow.shift();
  return minuteWindow.length < env.routing.perMinute;
}

/** Reserves one provider call of this kind, or returns a reason string if the quota forbids it. */
async function reserve(kind) {
  if (!env.routing.orsKey) return 'no_key';
  if (!underMinuteLimit()) return 'rate_limit';
  const limit = kind === 'geocode' ? env.routing.dailyGeocode : env.routing.dailyDirections;
  const { rows } = await db.query(
    `INSERT INTO api_usage (provider, kind, day, count) VALUES ($1,$2,CURRENT_DATE,1)
     ON CONFLICT (provider, kind, day) DO UPDATE SET count = api_usage.count + 1 RETURNING count`,
    [provider.name, kind]);
  if (rows[0].count > limit) {
    await db.query('UPDATE api_usage SET count = count - 1 WHERE provider=$1 AND kind=$2 AND day=CURRENT_DATE', [provider.name, kind]);
    return 'quota';
  }
  minuteWindow.push(Date.now());
  return null;
}

const REASON_TEXT = {
  no_key: 'Road routing is not set up on this server yet.',
  rate_limit: 'The routing service is busy. Try again in a minute.',
  quota: 'Today\'s free routing allowance has been used up.',
  auth: 'The routing API key was rejected.',
  no_route: 'No drivable road route was found between these places.',
  unavailable: 'The routing service is temporarily unavailable.',
  bad_input: 'The routing service could not use these locations.'
};

// ----------------------------------------------------------------- geocoding
const normText = t => t.toLowerCase().replace(/\s+/g, ' ').trim();

/** -> { source: 'cache'|'openrouteservice'|'unavailable', results:[...], reason? , message? } */
async function geocode(text) {
  const q = normText(String(text || '')).slice(0, 120);
  if (q.length < 3) return { source: 'none', results: [] };
  const key = `${provider.name}:${q}`;
  const hit = await db.query('SELECT results FROM geocode_cache WHERE query_key=$1', [key]);
  if (hit.rowCount) return { source: 'cache', results: hit.rows[0].results };

  const blocked = await reserve('geocode');
  if (blocked) return { source: 'unavailable', results: [], reason: blocked, message: REASON_TEXT[blocked] };
  try {
    const results = await provider.geocode(q);
    await db.query(
      `INSERT INTO geocode_cache (query_key, provider, results) VALUES ($1,$2,$3) ON CONFLICT (query_key) DO NOTHING`,
      [key, provider.name, JSON.stringify(results)]);
    return { source: provider.name, results };
  } catch (e) {
    const reason = e.kind || 'unavailable';
    return { source: 'unavailable', results: [], reason, message: REASON_TEXT[reason] || REASON_TEXT.unavailable };
  }
}

// ----------------------------------------------------------------- routing
function routeKey(points) {
  const s = points.map(p => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');
  return provider.name + ':' + crypto.createHash('sha1').update(s).digest('hex');
}

function straightLine(points, reason) {
  const legs = [];
  for (let i = 0; i < points.length - 1; i++) legs.push({ distance_m: Math.round(haversineKm(points[i], points[i + 1]) * 1000), duration_s: null });
  return {
    source: 'estimate',
    reason,
    message: (REASON_TEXT[reason] || REASON_TEXT.unavailable) + ' Showing straight-line estimates instead.',
    distance_m: legs.reduce((s, l) => s + l.distance_m, 0),
    duration_s: null,
    legs,
    geometry: points.map(p => [p.lng, p.lat]),
    key: null
  };
}

/**
 * points: [{lat,lng}] in travel order (start first).
 * -> { source:'openrouteservice'|'cache'|'estimate', distance_m, duration_s, legs, geometry, key, reason?, message? }
 * `refresh: true` bypasses the cache (still counted against the quota).
 */
async function route(points, { refresh = false } = {}) {
  if (points.length < 2) return { source: 'none', distance_m: 0, duration_s: 0, legs: [], geometry: points.map(p => [p.lng, p.lat]), key: null };
  const key = routeKey(points);
  if (!refresh) {
    const hit = await db.query('SELECT result FROM route_cache WHERE route_key=$1', [key]);
    if (hit.rowCount) return Object.assign({}, hit.rows[0].result, { source: 'cache', key });
  }
  const chunks = Math.ceil((points.length - 1) / (provider.MAX_WAYPOINTS - 1 || 49));
  let blocked = null;
  for (let i = 0; i < chunks && !blocked; i++) blocked = await reserve('directions');
  if (blocked) return straightLine(points, blocked);
  try {
    const r = await provider.route(points);
    const result = { distance_m: r.distance_m, duration_s: r.duration_s, legs: r.legs, geometry: r.geometry };
    if (result.legs.length !== points.length - 1) throw Object.assign(new Error('leg mismatch'), { kind: 'unavailable' });
    await db.query(
      `INSERT INTO route_cache (route_key, provider, result) VALUES ($1,$2,$3)
       ON CONFLICT (route_key) DO UPDATE SET result=EXCLUDED.result, created_at=now()`,
      [key, provider.name, JSON.stringify(result)]);
    return Object.assign({ source: provider.name, key }, result);
  } catch (e) {
    return straightLine(points, e.kind || 'unavailable');
  }
}

async function cachedGeometry(key) {
  if (!key) return null;
  const { rows } = await db.query('SELECT result FROM route_cache WHERE route_key=$1', [key]);
  return rows[0] ? rows[0].result.geometry : null;
}

function status() {
  return { provider: provider.name, configured: !!env.routing.orsKey };
}

module.exports = { geocode, route, cachedGeometry, status, REASON_TEXT };
