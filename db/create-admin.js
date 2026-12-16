'use strict';
// Creates (or promotes) an administrator.
// Usage: node db/create-admin.js <username> <email> <password>
const { getPool } = require('../src/config/db');
const { hashPassword, passwordProblem } = require('../src/services/password');

(async () => {
  const [username, email, password] = process.argv.slice(2);
  if (!username || !email || !password) {
    console.error('Usage: node db/create-admin.js <username> <email> <password>');
    process.exit(1);
  }
  const problem = passwordProblem(password);
  if (problem) { console.error(problem); process.exit(1); }
  const pool = getPool();
  try {
    const hash = await hashPassword(password);
    const { rows } = await pool.query(
      `INSERT INTO users (username, email, password_hash, role) VALUES ($1,$2,$3,'admin')
       ON CONFLICT (lower(email)) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash
       RETURNING id`, [username, email, hash]);
    await pool.query('INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [rows[0].id]);
    console.log(`Administrator ready: ${email}`);
  } catch (e) { console.error('Failed:', e.message); process.exitCode = 1; }
  finally { await pool.end(); }
})();
