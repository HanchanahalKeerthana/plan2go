'use strict';
const db = require('../config/db');

/** Match notifications are unique per (user, search, related search); other types always insert. */
async function notify(userId, type, message, link, searchId = null, relatedSearchId = null) {
  await db.query(
    `INSERT INTO notifications (user_id,type,message,link,search_id,related_search_id)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [userId, type, message, link, searchId, relatedSearchId]);
}
module.exports = { notify };
