'use strict';
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { limited } = require('../lib/ratelimit');
const { hashPassword, verifyPassword, passwordProblem } = require('../services/password');
const { createSession, destroySession, loadUser, requireAuth, ageFrom } = require('../middleware/auth');
const google = require('../integrations/google-auth/provider');

const ip = ctx => ctx.req.socket.remoteAddress || 'unknown';

function sessionUser(u) {
  const age = ageFrom(u.date_of_birth);
  return {
    id: u.id, username: u.username, email: u.email, role: u.role, age,
    profile_complete: !!u.date_of_birth,
    companion_eligible: age !== null && age >= 18
  };
}

module.exports = function register(router) {
  router.post('/api/auth/register', async ctx => {
    if (limited('reg:' + ip(ctx), 10, 15 * 60 * 1000)) throw new HttpError(429, 'Too many attempts. Please wait a few minutes.', 'RATE_LIMIT');
    const username = v.str(ctx.body.username, 30);
    const email = v.str(ctx.body.email, 254).toLowerCase();
    const { password, confirm_password } = ctx.body;
    const errors = {};
    if (!v.isUsername(username)) errors.username = 'Username must be 3 to 30 characters: letters, numbers, dot or underscore.';
    if (!v.isEmail(email)) errors.email = 'Enter a valid email address.';
    const pwProblem = passwordProblem(password);
    if (pwProblem) errors.password = pwProblem;
    else if (password !== confirm_password) errors.confirm_password = 'Passwords do not match.';
    if (Object.keys(errors).length) throw bad('Please fix the highlighted fields.', 'VALIDATION', { errors });

    const dup = await db.query('SELECT lower(username) AS u, lower(email) AS e FROM users WHERE lower(username)=lower($1) OR lower(email)=lower($2)', [username, email]);
    for (const r of dup.rows) {
      if (r.u === username.toLowerCase()) errors.username = 'That username is already taken.';
      if (r.e === email) errors.email = 'An account with this email already exists.';
    }
    if (Object.keys(errors).length) throw new HttpError(409, 'Please fix the highlighted fields.', 'DUPLICATE', { errors });

    const hash = await hashPassword(password);
    const client = await db.getPool().connect();
    let user;
    try {
      await client.query('BEGIN');
      user = (await client.query(
        `INSERT INTO users (username,email,password_hash) VALUES ($1,$2,$3)
         RETURNING id, username, email, role, date_of_birth, gender`, [username, email, hash])).rows[0];
      await client.query('INSERT INTO profiles (user_id) VALUES ($1)', [user.id]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') throw new HttpError(409, 'That username or email is already registered.', 'DUPLICATE');
      throw e;
    } finally { client.release(); }
    const cookie = await createSession(ctx, user.id);
    return ctx.json(201, { user: sessionUser(user) }, { 'Set-Cookie': cookie });
  });

  router.post('/api/auth/login', async ctx => {
    if (limited('login:' + ip(ctx), 10, 15 * 60 * 1000)) throw new HttpError(429, 'Too many login attempts. Please wait a few minutes.', 'RATE_LIMIT');
    const email = v.str(ctx.body.email, 254).toLowerCase();
    const password = typeof ctx.body.password === 'string' ? ctx.body.password : '';
    if (!email || !password) throw bad('Enter your email and password.', 'VALIDATION');
    const { rows } = await db.query(
      'SELECT id, username, email, role, password_hash, is_suspended, date_of_birth, gender FROM users WHERE lower(email)=$1', [email]);
    const u = rows[0];
    if (u && !u.password_hash) throw new HttpError(400, 'This account signs in with Google.', 'USE_GOOGLE');
    const ok = u && await verifyPassword(password, u.password_hash);
    if (!ok) throw new HttpError(401, 'Email or password is incorrect.', 'BAD_CREDENTIALS');
    if (u.is_suspended) throw new HttpError(403, 'This account has been suspended. Contact an administrator.', 'SUSPENDED');
    const cookie = await createSession(ctx, u.id);
    return ctx.json(200, { user: sessionUser(u) }, { 'Set-Cookie': cookie });
  });

  router.post('/api/auth/logout', async ctx => {
    const cookie = await destroySession(ctx);
    return ctx.json(200, { ok: true }, { 'Set-Cookie': cookie });
  });

  // Public: tells the pages whether to show the Google button, and which optional map tiles are configured.
  router.get('/api/auth/me', async ctx => {
    const u = await loadUser(ctx);
    const cfg = { google: google.enabled, tiles: ctx.env.tiles };
    if (!u) return { user: null, config: cfg };
    const unread = (await db.query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT is_read', [u.id])).rows[0].n;
    const msgs = (await db.query(
      `SELECT count(*)::int AS n FROM messages m JOIN connections c ON c.id=m.connection_id
        WHERE c.status='accepted' AND (c.sender_id=$1 OR c.receiver_id=$1) AND m.sender_id<>$1 AND m.read_at IS NULL`, [u.id])).rows[0].n;
    return { user: sessionUser(u), unread, unread_messages: msgs, config: cfg };
  });

  router.post('/api/auth/google', async ctx => {
    if (!google.enabled) throw new HttpError(501, 'Google Sign-In is not enabled yet.', 'GOOGLE_DISABLED');
    await google.verify(ctx.body);
  });

  router.post('/api/auth/change-password', requireAuth, async ctx => {
    const { current_password, new_password, confirm_password } = ctx.body;
    const row = (await db.query('SELECT password_hash FROM users WHERE id=$1', [ctx.user.id])).rows[0];
    if (!row.password_hash) throw bad('This account has no Plan 2 Go password.', 'NO_PASSWORD');
    if (!(await verifyPassword(current_password || '', row.password_hash))) throw new HttpError(400, 'Current password is incorrect.', 'BAD_CREDENTIALS', { errors: { current_password: 'Current password is incorrect.' } });
    const problem = passwordProblem(new_password);
    if (problem) throw bad(problem, 'VALIDATION', { errors: { new_password: problem } });
    if (new_password !== confirm_password) throw bad('Passwords do not match.', 'VALIDATION', { errors: { confirm_password: 'Passwords do not match.' } });
    await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashPassword(new_password), ctx.user.id]);
    return { ok: true };
  });
};
