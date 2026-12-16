# Integration slots

Everything that talks to an outside service lives here, behind a small
provider interface, so a provider can be swapped without touching trip,
user or companion code (SRS 2.5: providers must be replaceable).

| Folder        | Status        | Notes |
|---------------|---------------|-------|
| `routing/`    | Stage 4       | OpenRouteService: geocoding, road distance, duration, geometry. Key stays in `.env`; only the Node server calls it. Results cached in PostgreSQL. |
| `google-auth/`| Added later   | Google Sign-In. Email/password login works without it. |
| `storage/`    | Local disk now| Community and profile images are saved to `uploads/`. A cloud store can implement the same interface later. |
