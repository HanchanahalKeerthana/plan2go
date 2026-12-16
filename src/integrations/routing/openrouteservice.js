'use strict';
// OpenRouteService provider (https://openrouteservice.org). Called only from the Node backend.
// The API key comes from the ORS_API_KEY environment variable and is sent in an Authorization
// header; it is never written to HTML, JavaScript sent to the browser, or logs.
const env = require('../../config/env');

const TIMEOUT_MS = 15000;
const MAX_WAYPOINTS = 50;   // free-plan limit per directions request

class ProviderError extends Error {
  /** kind: 'no_key' | 'rate_limit' | 'quota' | 'no_route' | 'auth' | 'unavailable' | 'bad_input' */
  constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
}

async function call(path, init) {
  if (!env.routing.orsKey) throw new ProviderError('no_key', 'No ORS_API_KEY is configured.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(env.routing.orsBase + path, Object.assign({ signal: ctrl.signal }, init, {
      headers: Object.assign({ Authorization: env.routing.orsKey, Accept: 'application/json, application/geo+json' }, init.headers)
    }));
  } catch (e) {
    throw new ProviderError('unavailable', e.name === 'AbortError' ? 'The routing service timed out.' : 'The routing service could not be reached.');
  } finally { clearTimeout(timer); }

  if (res.ok) return res.json();
  let detail = '';
  let code = null;
  try { const j = await res.json(); detail = (j.error && (j.error.message || j.error)) || j.message || ''; code = j.error && j.error.code; } catch { /* ignore */ }
  if (res.status === 429) throw new ProviderError('rate_limit', 'The routing service rate limit was reached.', 429);
  if (res.status === 401 || res.status === 403) throw new ProviderError('auth', 'The routing API key was rejected or its quota is used up.', res.status);
  if (res.status === 404 || code === 2010 || code === 2009 || code === 2004) throw new ProviderError('no_route', 'No drivable road route was found between these places.', res.status);
  if (res.status === 400) throw new ProviderError('bad_input', 'The routing service rejected this request. ' + String(detail).slice(0, 120), 400);
  throw new ProviderError('unavailable', 'The routing service is temporarily unavailable.', res.status);
}

/** -> [{ label, lat, lng, country, region }] */
async function geocode(text, { size = 5 } = {}) {
  const q = new URLSearchParams({ text, size: String(size) });
  const json = await call('/geocode/search?' + q.toString(), { method: 'GET' });
  return (json.features || [])
    .filter(f => f.geometry && Array.isArray(f.geometry.coordinates))
    .map(f => ({
      label: f.properties.label || f.properties.name,
      name: f.properties.name,
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      country: f.properties.country || null,
      region: f.properties.region || null
    }));
}

/** One directions request for <= 50 waypoints. coordinates: [{lat,lng}] */
async function routeChunk(points) {
  const body = {
    coordinates: points.map(p => [p.lng, p.lat]),
    radiuses: points.map(() => -1),     // snap to the nearest road however far away
    instructions: false
  };
  const json = await call('/v2/directions/driving-car/geojson', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const f = json.features && json.features[0];
  if (!f || !f.geometry || !f.properties || !f.properties.summary) throw new ProviderError('unavailable', 'The routing service returned an unexpected response.');
  const segments = f.properties.segments || [];
  return {
    distance_m: f.properties.summary.distance,
    duration_s: f.properties.summary.duration,
    legs: segments.map(s => ({ distance_m: s.distance, duration_s: s.duration })),
    geometry: f.geometry.coordinates.map(c => [c[0], c[1]])
  };
}

/** -> { distance_m, duration_s, legs:[{distance_m,duration_s}], geometry:[[lng,lat],...] } through all points in order. */
async function route(points) {
  if (points.length < 2) throw new ProviderError('bad_input', 'A route needs at least two points.');
  if (points.length <= MAX_WAYPOINTS) return routeChunk(points);
  // Long itineraries: chunk with a shared end/start point and stitch the pieces together.
  const out = { distance_m: 0, duration_s: 0, legs: [], geometry: [] };
  for (let i = 0; i < points.length - 1; i += MAX_WAYPOINTS - 1) {
    const part = await routeChunk(points.slice(i, i + MAX_WAYPOINTS));
    out.distance_m += part.distance_m; out.duration_s += part.duration_s;
    out.legs.push(...part.legs);
    out.geometry.push(...(out.geometry.length ? part.geometry.slice(1) : part.geometry));
  }
  return out;
}

module.exports = { name: 'openrouteservice', geocode, route, ProviderError, MAX_WAYPOINTS };
