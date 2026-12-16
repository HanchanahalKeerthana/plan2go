'use strict';
// Geometry helpers. These are used for ordering places, spotting far-away places and drawing;
// displayed road distances always come from the routing provider (or are labelled as straight-line).

const R = 6371.0088; // km
const rad = d => (d * Math.PI) / 180;

/** Straight-line (great-circle) distance in km between two {lat,lng}. */
function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance in km from point p to the segment a-b (local equirectangular projection; fine at trip scale). */
function pointToSegmentKm(p, a, b) {
  const k = Math.cos(rad((a.lat + b.lat + p.lat) / 3));
  const X = q => q.lng * k * 111.32, Y = q => q.lat * 110.57;
  const px = X(p), py = Y(p), ax = X(a), ay = Y(a), bx = X(b), by = Y(b);
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Smallest distance from p to the polyline through points (array of {lat,lng}). */
function distanceToPathKm(p, points) {
  if (!points.length) return Infinity;
  if (points.length === 1) return haversineKm(p, points[0]);
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) best = Math.min(best, pointToSegmentKm(p, points[i], points[i + 1]));
  return best;
}

/** Reduces a [[lng,lat],...] line to at most maxPoints, keeping the shape (Douglas-Peucker with a growing tolerance). */
function simplifyLine(coords, maxPoints = 500) {
  if (coords.length <= maxPoints) return coords;
  const sq = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
    return x * x + y * y;
  };
  const run = tol => {
    const keep = new Uint8Array(coords.length);
    keep[0] = keep[coords.length - 1] = 1;
    const stack = [[0, coords.length - 1]];
    while (stack.length) {
      const [s, e] = stack.pop();
      let max = 0, idx = -1;
      for (let i = s + 1; i < e; i++) { const d = sq(coords[i], coords[s], coords[e]); if (d > max) { max = d; idx = i; } }
      if (max > tol * tol && idx !== -1) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
    }
    return coords.filter((_, i) => keep[i]);
  };
  let tol = 0.0002, out = coords;
  for (let i = 0; i < 20 && out.length > maxPoints; i++) { out = run(tol); tol *= 1.8; }
  return out;
}

module.exports = { haversineKm, pointToSegmentKm, distanceToPathKm, simplifyLine };
