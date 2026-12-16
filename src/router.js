'use strict';
// Minimal router with :params, JSON helpers and error handling.
const { HttpError, readBody, parseCookies } = require('./lib/http');

class Router {
  constructor() { this.routes = []; }

  add(method, path, ...handlers) {
    const keys = [];
    const re = new RegExp('^' + path.replace(/:([a-z_]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handlers });
  }
  get(p, ...h) { this.add('GET', p, ...h); }
  post(p, ...h) { this.add('POST', p, ...h); }
  put(p, ...h) { this.add('PUT', p, ...h); }
  del(p, ...h) { this.add('DELETE', p, ...h); }

  /** Handles /api requests. Resolves true when it produced a response. */
  async handle(req, res, url, env) {
    const route = this.routes.find(r => r.method === req.method && r.re.test(url.pathname));
    const ctx = {
      req, res, url, query: Object.fromEntries(url.searchParams), params: {}, body: {}, files: [], user: null,
      cookies: parseCookies(req), env,
      json(status, obj, headers) {
        const body = JSON.stringify(obj);
        res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers));
        res.end(body);
      }
    };
    try {
      // Basic CSRF defence: state-changing requests must carry a header a cross-site form cannot send.
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-requested-with'] !== 'plan2go') {
        throw new HttpError(403, 'Request was blocked for your protection. Reload the page and try again.', 'CSRF');
      }
      if (!route) throw new HttpError(404, 'Unknown API route.', 'NOT_FOUND');
      const m = route.re.exec(url.pathname);
      route.keys.forEach((k, i) => { ctx.params[k] = decodeURIComponent(m[i + 1]); });
      if (req.method === 'POST' || req.method === 'PUT') {
        const { body, files } = await readBody(req);
        ctx.body = body; ctx.files = files;
      }
      for (const h of route.handlers) {
        const out = await h(ctx);
        if (res.writableEnded) return;
        if (out !== undefined) return ctx.json(200, out);
      }
    } catch (err) {
      if (res.writableEnded) return;
      if (err instanceof HttpError) {
        return ctx.json(err.status, Object.assign({ error: err.message, code: err.code }, err.extra || {}));
      }
      console.error('Unhandled error:', err);
      if (err && err.code === 'DB_NOT_CONFIGURED') return ctx.json(503, { error: 'The database is not configured yet.', code: 'DB_NOT_CONFIGURED' });
      return ctx.json(500, { error: 'Something went wrong on our side. Please try again.', code: 'SERVER_ERROR' });
    }
  }
}
module.exports = Router;
