'use strict';
// GOOGLE SIGN-IN SLOT: not implemented yet. See README.md.
module.exports = {
  enabled: false,
  async verify() { throw Object.assign(new Error('Google Sign-In is not enabled.'), { code: 'GOOGLE_DISABLED' }); }
};
