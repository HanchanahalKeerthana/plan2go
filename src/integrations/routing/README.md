# Routing provider (OpenRouteService)

Planned for stage 4. Contract every provider must satisfy (see provider.js):

- `geocode(text)`            -> [{ label, lat, lng, country, region }]
- `route(coordinates[])`     -> { distanceMeters, durationSeconds, geometry: [[lng,lat],...], legs: [{distanceMeters, durationSeconds}] }

Rules:
- Only the backend calls the provider. The API key is read from `ORS_API_KEY`.
- Every geocode and route result is cached in PostgreSQL (tables `geocode_cache`, `route_cache`) keyed by normalised input, so repeated requests never hit the API.
- A request counter enforces the free-plan quotas set in `.env`.
- On failure (rate limit, no route, outage) the service returns `{ source: 'unavailable' }`. A straight-line estimate may be shown only if it is labelled "Straight-line estimate" in the UI. Distances and durations are never invented.
