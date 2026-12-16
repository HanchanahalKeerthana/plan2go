'use strict';
const db = require('../config/db');
const { bad, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const { requireAuth, ageFrom } = require('../middleware/auth');
const { publicUser, dateOnly } = require('../lib/shape');
const { saveImage, removeImage } = require('../services/upload');

const GENDERS = ['female', 'male', 'non-binary', 'prefer-not-to-say'];
const PROFILE_SQL = `SELECT u.id,u.username,u.email,u.gender,u.date_of_birth,u.role,p.home_city,p.preferences,p.profile_photo,p.bio
                       FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1`;

async function ownProfile(userId) {
  const r = (await db.query(PROFILE_SQL, [userId])).rows[0];
  return {
    id: r.id, username: r.username, email: r.email, gender: r.gender, role: r.role,
    date_of_birth: dateOnly(r.date_of_birth), age: ageFrom(r.date_of_birth),
    home_city: r.home_city, preferences: r.preferences || [], photo: r.profile_photo, bio: r.bio
  };
}

module.exports = function register(router) {
  router.get('/api/profile', requireAuth, async ctx => ({ profile: await ownProfile(ctx.user.id) }));

  router.put('/api/profile', requireAuth, async ctx => {
    const b = ctx.body, errors = {};
    const username = v.str(b.username, 30);
    if (!v.isUsername(username)) errors.username = 'Username must be 3 to 30 characters: letters, numbers, dot or underscore.';
    let dob = null;
    if (b.date_of_birth) {
      const d = v.parseDate(b.date_of_birth);
      if (!d) errors.date_of_birth = 'Enter a valid date of birth.';
      else if (b.date_of_birth > v.todayISO()) errors.date_of_birth = 'Date of birth cannot be in the future.';
      else if (d.getUTCFullYear() < 1900) errors.date_of_birth = 'Enter a valid date of birth.';
      else dob = b.date_of_birth;
    }
    const gender = b.gender ? v.str(b.gender, 20) : null;
    if (gender && !GENDERS.includes(gender)) errors.gender = 'Choose one of the listed options.';
    if (Object.keys(errors).length) throw bad('Please fix the highlighted fields.', 'VALIDATION', { errors });

    const dup = await db.query('SELECT 1 FROM users WHERE lower(username)=lower($1) AND id<>$2', [username, ctx.user.id]);
    if (dup.rowCount) throw new HttpError(409, 'That username is already taken.', 'DUPLICATE', { errors: { username: 'That username is already taken.' } });

    await db.query('UPDATE users SET username=$1, date_of_birth=$2, gender=$3 WHERE id=$4', [username, dob, gender, ctx.user.id]);
    await db.query(
      `INSERT INTO profiles (user_id, home_city, preferences, bio) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id) DO UPDATE SET home_city=EXCLUDED.home_city, preferences=EXCLUDED.preferences, bio=EXCLUDED.bio`,
      [ctx.user.id, v.str(b.home_city, 80) || null, v.strArray(b.preferences, 10, 30), v.str(b.bio, 300) || null]);
    return { profile: await ownProfile(ctx.user.id) };
  });

  router.post('/api/profile/photo', requireAuth, async ctx => {
    const file = ctx.files.find(f => f.name === 'photo');
    if (!file) throw bad('Choose an image to upload.', 'VALIDATION');
    const url = saveImage(file, 'profiles');
    const old = (await db.query('SELECT profile_photo FROM profiles WHERE user_id=$1', [ctx.user.id])).rows[0];
    await db.query(
      `INSERT INTO profiles (user_id, profile_photo) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET profile_photo=EXCLUDED.profile_photo`, [ctx.user.id, url]);
    if (old) removeImage(old.profile_photo);
    return { photo: url };
  });

  router.del('/api/profile/photo', requireAuth, async ctx => {
    const old = (await db.query('SELECT profile_photo FROM profiles WHERE user_id=$1', [ctx.user.id])).rows[0];
    await db.query('UPDATE profiles SET profile_photo=NULL WHERE user_id=$1', [ctx.user.id]);
    if (old) removeImage(old.profile_photo);
    return { ok: true };
  });

  // What other people can see. Never includes email, date of birth, wishlist, trips or messages.
  router.get('/api/users/:id/public', requireAuth, async ctx => {
    const id = v.id(ctx.params.id);
    const blocked = await db.query(
      'SELECT 1 FROM user_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [ctx.user.id, id]);
    if (blocked.rowCount) throw new HttpError(404, 'This profile is not available.', 'NOT_FOUND');
    const r = (await db.query(PROFILE_SQL + ' AND NOT u.is_suspended', [id]).catch(() => null));
    const row = (await db.query(`SELECT u.id,u.username,u.gender,u.date_of_birth,p.home_city,p.preferences,p.profile_photo,p.bio
        FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1 AND NOT u.is_suspended`, [id])).rows[0];
    if (!row) throw new HttpError(404, 'This profile is not available.', 'NOT_FOUND');
    return { user: publicUser(row) };
  });
};
