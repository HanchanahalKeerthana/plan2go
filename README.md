# Plan 2 Go: Travel Planning and Companion Discovery

Plan day-wise trips with real road distances, discover places, share photos with the community and meet travellers heading the same way.

Built only with HTML5, CSS3, Bootstrap 5 (vendored), vanilla JavaScript, Node.js (built-in `http` and `crypto`) and PostgreSQL. The only npm dependency is `pg`.

## 1. What you need

- Node.js 18 or newer
- PostgreSQL 13 or newer (the schema uses the `btree_gist` extension, which ships with standard PostgreSQL)
- Optional: a free OpenRouteService API key for real road routing

## 2. Setup

```bash
# 1. install the one dependency
npm install

# 2. create a database (example)
createdb plan2go

# 3. configure
cp .env.example .env
#    edit .env: set DATABASE_URL, and a long random SESSION_SECRET

# 4. create tables and load the sample data
npm run setup            # same as: node db/migrate.js && node db/seed.js

# 5. create your administrator account
node db/create-admin.js admin you@example.com 'A-strong-Passw0rd!'

# 6. run
npm start                # http://localhost:3000
```

`db/migrate.js` and `db/seed.js` are safe to run again; they never duplicate data.
To start from nothing, drop and recreate the database and repeat steps 2 to 5.

### Demo accounts (sample data)

Six demo travellers are created by the seed script. All use the password `Demo@1234`:
`meera@demo.plan2go.local`, `arjun@…`, `sana@…`, `rohan@…`, `divya@…`, `kabir@…` (all `@demo.plan2go.local`).
Seed destinations, places, posts and companion searches are flagged `is_seed` / `is_demo` in the database and labelled "sample" in the pages.
Fees, timings and coordinates in the seed data are approximate and for development only. Delete the demo users before going live.

## 3. Real road routing (OpenRouteService)

1. Create a free account at <https://openrouteservice.org> and copy an API key.
2. Put it in `.env`: `ORS_API_KEY=...`
3. Restart the server.

How it behaves:

- The key is only ever used on the server. The browser never sees it.
- Every geocode and route result is cached in PostgreSQL (`geocode_cache`, `route_cache`), so repeats cost nothing.
- Daily and per-minute counters keep usage inside the free plan. Adjust `ORS_DAILY_LIMIT_DIRECTIONS`, `ORS_DAILY_LIMIT_GEOCODE` and `ORS_PER_MINUTE_LIMIT` in `.env` to match the limits shown on your ORS dashboard.
- If the key is missing, the quota is used up or ORS is unreachable, trips still work. Distances are shown as **straight-line estimates**, clearly badged, with no driving time. Nothing is invented.
- Itinerary maps are drawn as SVG from the real road geometry. Optional background tiles: set `MAP_TILE_URL` (and `MAP_TILE_ATTRIBUTION`) only if your tile provider's terms allow it.
- To swap providers, add a module under `src/integrations/routing/` (see its README).

## 4. Google Sign-In (later)

Not enabled. The slot is ready: `src/integrations/google-auth/` (see its README) and the hidden button on `login.html`. Fill in the `GOOGLE_*` variables and implement `verify()` when you are ready.

## 5. Your photographs

Pages show designed placeholders until you add images. Drop files into `public/assets/images/` using the names listed in `public/assets/images/README.md`. Nothing else needs to change. Images uploaded by users are stored in `uploads/`.

## 6. Features

| Area | Pages |
| --- | --- |
| Accounts | `register.html`, `login.html`, `profile.html` (photo, password, blocked users) |
| Discover | `discover.html` (categories, search, destination pages), `place.html`, `wishlist.html` |
| Trips | `trip-planner.html` (details, place suggestions, far-place confirmation), `itinerary.html` (day-wise route, SVG map, costs, budget, reorder, recalculate), `my-trips.html` |
| Community | `community.html`, `create-post.html` (create and edit), likes, reports |
| Companions | `companion-search.html` (non-overlapping searches), `companions.html` (matches and compatibility), `connections.html` (requests and private chat), block and report |
| Other | `dashboard.html`, `notifications.html`, `admin.html` (reports, users, posts) |

Chat is a simple one-to-one text chat that opens after a request is accepted. It refreshes by polling every 4 seconds (no WebSockets).

## 7. Project structure

```
server.js                 HTTP server, static files, security headers
db/                       schema.sql, migrate.js, seed.js, seed-data.js, create-admin.js
src/config/               env loader, PostgreSQL pool
src/controllers/          one file per API area
src/services/             routing, trip engine, matching, passwords, uploads, notifications
src/integrations/         routing provider, google-auth slot, storage notes
src/lib, src/middleware/  helpers, auth
public/                   HTML pages, css/, js/, vendor/ (Bootstrap), fonts/, assets/images/
uploads/                  user uploads (created at runtime)
```

## 8. Security notes

- Passwords: scrypt with per-user salt. Rules: 8+ characters with upper case, lower case and a special character.
- Sessions: random token in an HttpOnly, SameSite=Lax cookie; only a hash is stored in the database. Set `NODE_ENV=production` behind HTTPS so cookies are marked Secure.
- All SQL is parameterised. Every API checks ownership; other people's trips, searches and chats return 404.
- CSRF: state-changing requests need the `X-Requested-With: plan2go` header, which the pages send.
- Content-Security-Policy `script-src 'self'`: pages use no inline scripts.
- Login and registration are rate limited (in memory; use a shared store if you run several processes).
- Uploads: type checked from file contents (JPG, PNG, WebP), 5 MB limit, stored outside `public/`.
- Companion features are limited to users aged 18 and over. Blocking removes people from each other's matches, posts and chats.
- Costs and distances are estimates. The app does not book travel or take payments.

## 9. Troubleshooting

- `DATABASE_URL is not set`: create `.env` from `.env.example`.
- `extension "btree_gist" is not available`: install the PostgreSQL contrib package for your OS.
- Too many login attempts: wait 15 minutes or restart the server (the limiter is in memory).
- Straight-line badge on every trip: `ORS_API_KEY` is missing or invalid, or the daily allowance is used up.
