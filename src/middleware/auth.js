'use strict';
const crypto = require('crypto');
const db = require('../config/db');
const { HttpError } = require('../lib/http');

const COOKIE = 'p2g_sid';
const SESSION_DAYS = 7;
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

function cookieHeader(value, maxAgeSec, secure) {
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}
const isSecure = req => req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';

/** Creates a session row and returns the Set-Cookie header value. Only a hash of the token is stored. */
async function createSession(ctx, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + ($3 || ' days')::interval)`,
    [sha(token), userId, String(SESSION_DAYS)]);
  return cookieHeader(token, SESSION_DAYS * 86400, isSecure(ctx.req));
}

async function destroySession(ctx) {
  const token = ctx.cookies[COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash=$1', [sha(token)]);
  return cookieHeader('', 0, isSecure(ctx.req));
}

/** Loads ctx.user when a valid session cookie is present (does not reject). */
async function loadUser(ctx) {
  const token = ctx.cookies[COOKIE];
  if (!token) return null;
  const { rows } = await db.query(
    `SELECT u.id, u.username, u.email, u.role, u.is_suspended, u.date_of_birth, u.gender
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash=$1 AND s.expires_at > now()`, [sha(token)]);
  const u = rows[0];
  if (!u || u.is_suspended) return null;
  ctx.user = u;
  return u;
}

async function requireAuth(ctx) {
  if (!(await loadUser(ctx))) throw new HttpError(401, 'Please log in to continue.', 'AUTH_REQUIRED');
}
async function requireAdmin(ctx) {
  await requireAuth(ctx);
  if (ctx.user.role !== 'admin') throw new HttpError(403, 'Administrator access is required.', 'FORBIDDEN');
}

/** Age in whole years from a Date/ISO string; null if unknown. */
function ageFrom(dob) {
  if (!dob) return null;
  const d = dob instanceof Date ? dob : new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

module.exports = { createSession, destroySession, loadUser, requireAuth, requireAdmin, ageFrom };
