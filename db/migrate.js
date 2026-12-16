'use strict';
// Creates all tables. Safe to run repeatedly.   Usage: node db/migrate.js
const fs = require('fs');
const path = require('path');
const { getPool } = require('../src/config/db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  try {
    await getPool().query(sql);
    console.log('Schema applied.');
  } catch (e) {
    console.error('Schema failed:', e.message);
    process.exitCode = 1;
  } finally {
    await getPool().end();
  }
})();
