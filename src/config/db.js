'use strict';
// DATABASE CONNECTION SLOT. All SQL in the app goes through query() with
// parameterised statements: query('SELECT * FROM users WHERE id = $1', [id]).
const { Pool } = require('pg');
const env = require('./env');

let pool = null;

function getPool() {
  if (!env.databaseUrl) {
    const err = new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  if (!pool) pool = new Pool({ connectionString: env.databaseUrl, max: 10 });
  return pool;
}

const query = (text, params) => getPool().query(text, params);
module.exports = { query, getPool };
