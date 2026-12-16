'use strict';
// Minimal .env loader (no dotenv dependency). Real environment variables win.
const fs = require('fs');
const path = require('path');

function load() {
  const file = path.join(__dirname, '..', '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
load();

module.exports = {
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  routing: {
    provider: process.env.ROUTING_PROVIDER || 'openrouteservice',
    orsKey: process.env.ORS_API_KEY || '',
    orsBase: process.env.ORS_BASE_URL || 'https://api.openrouteservice.org',
    dailyDirections: Number(process.env.ORS_DAILY_LIMIT_DIRECTIONS) || 2000,
    dailyGeocode: Number(process.env.ORS_DAILY_LIMIT_GEOCODE) || 1000,
    perMinute: Number(process.env.ORS_PER_MINUTE_LIMIT) || 40
  },
  // Optional map-tile background for the route drawing (leave empty for a clean line-only map).
  tiles: process.env.MAP_TILE_URL ? { url: process.env.MAP_TILE_URL, attribution: process.env.MAP_TILE_ATTRIBUTION || '' } : null,
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || ''
  }
};
