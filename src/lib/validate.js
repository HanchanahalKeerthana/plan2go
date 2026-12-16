'use strict';
const { bad } = require('./http');

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isEmail = v => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const isUsername = v => typeof v === 'string' && /^[A-Za-z0-9_.]{3,30}$/.test(v);

/** Validates YYYY-MM-DD and returns a Date at UTC midnight, or null. */
function parseDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : d;
}
const todayISO = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((b - a) / 86400000);

function num(v, name, { min = -Infinity, max = Infinity, int = false } = {}) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw bad(`${name} is not valid.`, 'VALIDATION', { field: name });
  }
  return n;
}
function coords(lat, lng, name = 'Location') {
  return { lat: num(lat, `${name} latitude`, { min: -90, max: 90 }), lng: num(lng, `${name} longitude`, { min: -180, max: 180 }) };
}
function id(v, name = 'id') {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw bad(`${name} is not valid.`, 'VALIDATION');
  return n;
}
const strArray = (v, maxItems, maxLen) =>
  Array.isArray(v) ? [...new Set(v.map(x => str(x, maxLen)).filter(Boolean))].slice(0, maxItems) : [];

module.exports = { str, isEmail, isUsername, parseDate, todayISO, daysBetween, num, coords, id, strArray };
