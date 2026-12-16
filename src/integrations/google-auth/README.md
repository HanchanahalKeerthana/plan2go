# Google Sign-In slot

Intentionally empty for now. When added:
1. Fill GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI in `.env`.
2. Implement `verify(code)` in `provider.js` returning { googleId, email, name }.
3. Google users have no Plan 2 Go password (SRS 2.5); `users.password_hash` stays NULL and `users.google_id` is set.
The login and register pages already reserve a spot for the Google button.
