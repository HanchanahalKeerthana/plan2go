'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const env = require('./src/config/env');
const Router = require('./src/router');

const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(__dirname, 'uploads');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

// ---- API routes
const router = new Router();
[
  'auth', 'profile', 'discover', 'trips', 'posts', 'companions', 'connections', 'notifications', 'dashboard', 'admin'
].forEach(name => require(`./src/controllers/${name}`)(router));

// ---- security headers (script-src 'self' means the pages never rely on inline scripts)
const tileHost = (() => { try { return env.tiles ? new URL(env.tiles.url.replace(/\{[^}]+\}/g, '0')).origin : ''; } catch { return ''; } })();
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob: ${tileHost}`.trim(),
  "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"
].join('; ');
const SECURITY = {
  'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};
env.tiles = env.tiles || null;

function send(res, code, body, type, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': type }, extra));
  res.end(body);
}

function notFound(res) {
  fs.readFile(path.join(PUBLIC, '404.html'), (e, data) => send(res, 404, e ? 'Not found' : data, e ? 'text/plain' : MIME['.html']));
}

function serveFile(res, root, rel) {
  if (rel.split('/').some(seg => seg.startsWith('.'))) return notFound(res);          // no dotfiles
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    const ext = path.extname(file).toLowerCase();
    if (!MIME[ext]) return notFound(res);
    const cache = /\.(woff2|jpe?g|png|webp|svg)$/.test(ext) ? 'public, max-age=3600' : 'no-cache';
    res.writeHead(200, { 'Content-Type': MIME[ext], 'Cache-Control': cache });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request', 'text/plain'); }

  if (pathname === '/api/health') return send(res, 200, JSON.stringify({ ok: true, time: new Date().toISOString() }), MIME['.json']);
  if (pathname.startsWith('/api/')) return router.handle(req, res, url, env);

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  if (pathname.startsWith('/uploads/')) return serveFile(res, UPLOADS, pathname.slice('/uploads/'.length));
  if (pathname === '/') pathname = '/index.html';
  serveFile(res, PUBLIC, pathname.replace(/^\/+/, ''));
});

if (require.main === module) {
  server.listen(env.port, () => {
    console.log(`Plan 2 Go running at http://localhost:${env.port}`);
    if (!env.databaseUrl) console.warn('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
    if (!env.routing.orsKey) console.warn('ORS_API_KEY is not set. Trips will use clearly-labelled straight-line estimates until you add a key.');
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
module.exports = server;
