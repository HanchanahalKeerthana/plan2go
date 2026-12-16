'use strict';
// Shapes database rows for the browser. Private fields (email, date of birth, wishlist, ...)
// are never included in anything built by publicUser().
const { ageFrom } = require('../middleware/auth');

const publicUser = r => ({
  id: r.id,
  username: r.username,
  age: ageFrom(r.date_of_birth),
  gender: r.gender || null,
  home_city: r.home_city || null,
  preferences: r.preferences || [],
  photo: r.profile_photo || null,
  bio: r.bio || null
});
const iso = d => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
// pg returns DATE columns as local-midnight Dates; format without timezone shifts
const dateOnly = d => {
  if (!(d instanceof Date)) return d;
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
module.exports = { publicUser, iso, dateOnly };
