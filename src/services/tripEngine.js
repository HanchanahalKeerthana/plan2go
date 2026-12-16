'use strict';
// Itinerary generation, day-wise route figures, far-place detection and cost estimates.
// Straight-line distance is used only to ORDER places and to spot places far from the route;
// the distances shown to users come from the routing service (or are labelled as straight-line).
const { haversineKm, distanceToPathKm } = require('../lib/geo');

const FAR_KM = 100;          // a place further than this from the trip's route needs an explicit confirmation
const NEARBY_KM = 60;        // "relevant" suggestions are within this distance of a destination

// Planning assumptions (INR). Shown to the user with every estimate, which is always approximate.
const ASSUMPTIONS = {
  currency: 'INR',
  transport_per_km_per_vehicle: 8,
  seats_per_vehicle: 4,
  stay_per_room_per_night: 1500,
  guests_per_room: 2,
  food_per_person_per_day: 450
};

function tripDays(startISO, endISO) {
  return Math.round((new Date(endISO + 'T00:00:00Z') - new Date(startISO + 'T00:00:00Z')) / 86400000) + 1;
}

/** Group places by nearest destination (kept in the user's destination order), nearest-neighbour inside each group. */
function groupPlaces(destinations, places) {
  const groups = destinations.map(() => []);
  for (const p of places) {
    let best = 0, bestD = Infinity;
    destinations.forEach((d, i) => { const km = haversineKm(d, p); if (km < bestD) { bestD = km; best = i; } });
    groups[best].push(p);
  }
  return groups.map((g, i) => {
    const out = [];
    let cur = destinations[i];
    const left = g.slice();
    while (left.length) {
      let bi = 0, bd = Infinity;
      left.forEach((p, j) => { const km = haversineKm(cur, p); if (km < bd) { bd = km; bi = j; } });
      const next = left.splice(bi, 1)[0];
      out.push(next);
      cur = next;
    }
    return out;
  });
}
const orderPlaces = (destinations, places) => groupPlaces(destinations, places).flat();
const hoursOf = list => list.reduce((s, p) => s + Number(p.visit_hours || 2), 0);

/** Spread an ordered list over `days` days, balancing by visit hours. -> [{place_id, visit_day, sequence_no}] */
function distributeDays(ordered, days, firstDay = 1) {
  if (!ordered.length) return [];
  const target = hoursOf(ordered) / days;
  const out = [];
  let day = 1, hours = 0, seq = 0;
  ordered.forEach((p, i) => {
    const h = Number(p.visit_hours || 2);
    const remainingPlaces = ordered.length - i;
    const remainingDays = days - day;
    // move on when the day is full, or when we must spread places so later days are not left empty
    if (day < days && seq > 0 && (hours + h / 2 > target || remainingPlaces <= remainingDays)) { day++; hours = 0; seq = 0; }
    seq++; hours += h;
    out.push({ place_id: p.id, visit_day: firstDay + day - 1, sequence_no: seq });
  });
  return out;
}

/**
 * Build a day-wise itinerary. When there are enough days, each destination gets its own block of days so a
 * single day never jumps between far-apart destinations; otherwise places are spread by visit time.
 */
function generateItinerary({ destinations, places, days }) {
  const groups = groupPlaces(destinations, places).filter(g => g.length);
  if (!groups.length) return [];
  if (groups.length > days) return distributeDays(groups.flat(), days);
  // one day per group, then hand out the spare days to the groups with the most visiting time
  const alloc = groups.map(() => 1);
  for (let spare = days - groups.length; spare > 0; spare--) {
    let bi = 0, bv = -1;
    groups.forEach((g, i) => { const v = hoursOf(g) / alloc[i]; if (alloc[i] < g.length && v > bv) { bv = v; bi = i; } });
    if (bv < 0) break;      // every group already has a day per place
    alloc[bi]++;
  }
  const out = [];
  let first = 1;
  groups.forEach((g, i) => { out.push(...distributeDays(g, alloc[i], first)); first += alloc[i]; });
  return out;
}

/** Waypoints for routing: start, then every place in day/sequence order (or destinations if no places). */
function buildWaypoints(start, destinations, orderedPlaces) {
  const stops = orderedPlaces.length
    ? orderedPlaces.map(p => ({ kind: 'place', id: p.id, name: p.name, lat: p.lat, lng: p.lng, day: p.visit_day }))
    : destinations.map(d => ({ kind: 'destination', name: d.name, lat: d.lat, lng: d.lng, day: 1 }));
  return { stops, points: [{ lat: start.lat, lng: start.lng }, ...stops.map(s => ({ lat: s.lat, lng: s.lng }))] };
}

/** Combine route legs with the stops to produce per-leg and per-day figures. */
function dayBreakdown(startName, stops, route, days) {
  const legs = stops.map((s, i) => ({
    from: i === 0 ? startName : stops[i - 1].name,
    to: s.name,
    day: s.day,
    distance_m: route.legs[i] ? route.legs[i].distance_m : null,
    duration_s: route.legs[i] ? route.legs[i].duration_s : null
  }));
  const perDay = [];
  for (let d = 1; d <= days; d++) {
    const ls = legs.filter(l => l.day === d);
    const known = ls.every(l => l.duration_s !== null);
    perDay.push({
      day: d,
      stops: ls.length,
      distance_m: ls.reduce((s, l) => s + (l.distance_m || 0), 0),
      duration_s: ls.length && known ? ls.reduce((s, l) => s + l.duration_s, 0) : (ls.length ? null : 0)
    });
  }
  return { legs, perDay };
}

/** Approximate costs. Travel + activities are compared with the budget (SRS FR-9); stay and food form the wider estimate (FR-21). */
function estimate({ distance_m, travellers, days, budget, places, distanceBasis }) {
  const A = ASSUMPTIONS;
  const km = (distance_m || 0) / 1000;
  const vehicles = Math.ceil(travellers / A.seats_per_vehicle);
  const rooms = Math.ceil(travellers / A.guests_per_room);
  const nights = Math.max(0, days - 1);
  const transport = Math.round(km * A.transport_per_km_per_vehicle * vehicles);
  const activities = Math.round(places.reduce((s, p) => s + Number(p.entry_fee || 0), 0) * travellers);
  const stay = nights * rooms * A.stay_per_room_per_night;
  const food = days * travellers * A.food_per_person_per_day;
  const core = transport + activities;
  const total = core + stay + food;
  return {
    approximate: true,
    distance_basis: distanceBasis,            // 'road' or 'straight-line'
    transport, activities, stay, food,
    travel_and_activities: core,
    total,
    budget: Number(budget),
    budget_status: core <= budget ? 'within' : 'over',
    over_by: core > budget ? core - Math.round(Number(budget)) : 0,
    total_status: total <= budget ? 'within' : 'over',
    assumptions: Object.assign({ vehicles, rooms, nights }, A)
  };
}

/** Which of the given places are far from the trip's route (start, then destinations)? -> [{id, km}] */
function farPlaces(start, destinations, places) {
  const path = [start, ...destinations].map(p => ({ lat: p.lat, lng: p.lng }));
  return places
    .map(p => ({ id: p.id, name: p.name, km: Math.round(distanceToPathKm(p, path)) }))
    .filter(x => x.km > FAR_KM);
}

module.exports = { FAR_KM, NEARBY_KM, ASSUMPTIONS, tripDays, orderPlaces, distributeDays, generateItinerary, buildWaypoints, dayBreakdown, estimate, farPlaces };
