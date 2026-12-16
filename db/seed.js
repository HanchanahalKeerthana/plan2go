'use strict';
// Loads development data. Safe to run repeatedly (existing rows are skipped).
// Usage: node db/seed.js
// Seeded rows are flagged (destinations.is_seed, places.is_seed, community_posts.is_seed, users.is_demo)
// so they are always distinguishable from real user content.
const { getPool } = require('../src/config/db');
const { hashPassword } = require('../src/services/password');
const data = require('./seed-data');

const DEMO_PASSWORD = 'Demo@1234';
const iso = d => d.toISOString().slice(0, 10);
const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

(async () => {
  const pool = getPool();
  try {
    // destinations
    for (const [slug, name, state, category, lat, lng, description] of data.destinations) {
      await pool.query(
        `INSERT INTO destinations (slug,name,state,category,lat,lng,description,is_seed)
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) ON CONFLICT (slug) DO NOTHING`,
        [slug, name, state, category, lat, lng, description]);
    }
    const destRows = (await pool.query('SELECT id, slug FROM destinations')).rows;
    const destId = Object.fromEntries(destRows.map(r => [r.slug, r.id]));

    // places
    for (const [slug, name, category, lat, lng, fee, hours, description] of data.places) {
      await pool.query(
        `INSERT INTO places (destination_id,name,category,description,lat,lng,entry_fee,visit_hours,is_seed)
         SELECT $1::int,$2::varchar,$3::varchar,$4::text,$5::float8,$6::float8,$7::numeric,$8::numeric,TRUE
         WHERE NOT EXISTS (SELECT 1 FROM places WHERE destination_id=$1::int AND name=$2::varchar)`,
        [destId[slug], name, category, description, lat, lng, fee, hours]);
    }

    // demo users
    const hash = await hashPassword(DEMO_PASSWORD);
    const userId = {};
    for (const [username, email, dob, gender, city, prefs] of data.demoUsers) {
      const { rows } = await pool.query(
        `INSERT INTO users (username,email,password_hash,date_of_birth,gender,is_demo)
         VALUES ($1,$2,$3,$4,$5,TRUE) ON CONFLICT (lower(email)) DO UPDATE SET is_demo=TRUE RETURNING id`,
        [username, email, hash, dob, gender]);
      userId[username] = rows[0].id;
      await pool.query(
        `INSERT INTO profiles (user_id, home_city, preferences) VALUES ($1,$2,$3)
         ON CONFLICT (user_id) DO NOTHING`, [rows[0].id, city, prefs]);
    }

    // demo community posts (image files are placeholders until you add photographs)
    let n = 0;
    for (const [slug, placeName, caption, username] of data.posts) {
      n++;
      const place = (await pool.query('SELECT id FROM places WHERE destination_id=$1 AND name=$2', [destId[slug], placeName])).rows[0];
      if (!place) continue;
      const exists = await pool.query('SELECT 1 FROM community_posts WHERE is_seed AND user_id=$1 AND place_id=$2', [userId[username], place.id]);
      if (exists.rowCount) continue;
      const post = (await pool.query(
        `INSERT INTO community_posts (user_id,place_id,caption,is_seed,created_at)
         VALUES ($1,$2,$3,TRUE, now() - ($4 || ' hours')::interval) RETURNING id`,
        [userId[username], place.id, caption, String(n * 7)])).rows[0];
      await pool.query('INSERT INTO post_images (post_id,image_url,position) VALUES ($1,$2,1)', [post.id, `assets/images/community/post-${n}.jpg`]);
    }

    // demo companion searches (relative dates so matches are always visible)
    const searches = [
      ['meera_k', ['Hampi'], inDays(21), inDays(25), 'balanced', ['heritage','photography']],
      ['arjun_h', ['Hampi','Gokarna'], inDays(23), inDays(28), 'budget', ['beaches','heritage']],
      ['sana_p', ['Gokarna'], inDays(26), inDays(30), 'budget', ['trekking','beaches']],
      ['rohan_b', ['Coorg'], inDays(35), inDays(38), 'balanced', ['nature','photography']],
      ['divya_m', ['Munnar'], inDays(40), inDays(44), 'comfort', ['nature','tea']],
      ['kabir_s', ['Jaisalmer','Jaipur'], inDays(50), inDays(56), 'balanced', ['heritage','desert']]
    ];
    for (const [username, dests, s, e, style, interests] of searches) {
      await pool.query(
        `INSERT INTO companion_searches (user_id,destinations,start_date,end_date,travel_style,interests,notes)
         SELECT $1::int,$2::text[],$3::date,$4::date,$5::varchar,$6::text[],'Sample search'
         WHERE NOT EXISTS (SELECT 1 FROM companion_searches WHERE user_id=$1::int AND status='active')`,
        [userId[username], dests, s, e, style, interests]);
    }

    const counts = await pool.query(`SELECT (SELECT count(*) FROM destinations) d, (SELECT count(*) FROM places) p, (SELECT count(*) FROM users WHERE is_demo) u`);
    console.log('Seed complete:', counts.rows[0]);
    console.log(`Demo accounts: meera@demo.plan2go.local (and arjun, sana, rohan, divya, kabir) / password: ${DEMO_PASSWORD}`);
  } catch (e) {
    console.error('Seed failed:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
