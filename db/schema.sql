-- Plan 2 Go: PostgreSQL schema (idempotent: safe to run more than once).
-- Based on the SRS ER diagram (Figure 5.4). Additions beyond the diagram are marked [ADDED].

CREATE EXTENSION IF NOT EXISTS btree_gist;   -- needed for the "no overlapping active searches" rule

-- ---------------------------------------------------------------- users
CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  username       VARCHAR(30)  NOT NULL,
  email          VARCHAR(254) NOT NULL,
  password_hash  TEXT,                                   -- NULL for Google-only accounts (SRS 2.5)
  google_id      TEXT UNIQUE,                            -- reserved for the Google Sign-In slot
  date_of_birth  DATE,
  gender         VARCHAR(20),
  role           VARCHAR(10)  NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),   -- [ADDED]
  is_suspended   BOOLEAN      NOT NULL DEFAULT FALSE,    -- [ADDED] moderation
  is_demo        BOOLEAN      NOT NULL DEFAULT FALSE,    -- [ADDED] seeded sample accounts
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT users_username_format CHECK (username ~ '^[A-Za-z0-9_.]{3,30}$'),
  CONSTRAINT users_dob_not_future  CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE),
  CONSTRAINT users_gender_values   CHECK (gender IS NULL OR gender IN ('female','male','non-binary','prefer-not-to-say')),
  CONSTRAINT users_password_or_google CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_ci ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_ci    ON users (lower(email));

CREATE TABLE IF NOT EXISTS profiles (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,   -- 1:1 with users
  home_city     VARCHAR(80),
  preferences   TEXT[]  NOT NULL DEFAULT '{}',           -- preferred types of travel places
  profile_photo TEXT,
  bio           VARCHAR(300)                                                     -- [ADDED]
);

CREATE TABLE IF NOT EXISTS sessions (                                          -- [ADDED] server-side sessions
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx    ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- ---------------------------------------------------------------- destinations and places
CREATE TABLE IF NOT EXISTS destinations (
  id          SERIAL PRIMARY KEY,
  slug        VARCHAR(60) NOT NULL UNIQUE,               -- also the photo filename: assets/images/destinations/<slug>.jpg
  name        VARCHAR(80) NOT NULL,
  state       VARCHAR(80),
  country     VARCHAR(60) NOT NULL DEFAULT 'India',
  category    VARCHAR(20) NOT NULL CHECK (category IN ('mountains','beaches','forests','deserts','heritage','city')),
  description TEXT,
  lat         DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  is_seed     BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS destinations_category_idx ON destinations (category);

CREATE TABLE IF NOT EXISTS places (
  id              SERIAL PRIMARY KEY,
  destination_id  INTEGER REFERENCES destinations(id) ON DELETE SET NULL,
  name            VARCHAR(120) NOT NULL,
  category        VARCHAR(20)  NOT NULL DEFAULT 'sightseeing',
  description     TEXT,
  address         VARCHAR(200),
  lat             DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng             DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  entry_fee       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),   -- approximate, per person, INR
  visit_hours     NUMERIC(3,1)  NOT NULL DEFAULT 2 CHECK (visit_hours > 0),  -- typical time needed
  is_seed         BOOLEAN NOT NULL DEFAULT FALSE,        -- TRUE = development data, FALSE = created by a user
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS places_destination_idx ON places (destination_id);
CREATE INDEX IF NOT EXISTS places_category_idx    ON places (category);
CREATE INDEX IF NOT EXISTS places_name_lower_idx  ON places (lower(name));
CREATE INDEX IF NOT EXISTS places_fts_idx ON places USING GIN (to_tsvector('simple', name || ' ' || coalesce(description,'')));

CREATE TABLE IF NOT EXISTS wishlist (
  id       SERIAL PRIMARY KEY,
  user_id  INTEGER NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, place_id)
);

CREATE TABLE IF NOT EXISTS recent_views (                                      -- [ADDED] "recently explored"
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind      VARCHAR(12) NOT NULL CHECK (kind IN ('destination','place')),
  ref_id    INTEGER NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ref_id)
);

-- ---------------------------------------------------------------- trips
CREATE TABLE IF NOT EXISTS trips (
  id                  SERIAL PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title               VARCHAR(100) NOT NULL,
  start_location      VARCHAR(120) NOT NULL,
  start_lat           DOUBLE PRECISION NOT NULL CHECK (start_lat BETWEEN -90 AND 90),
  start_lng           DOUBLE PRECISION NOT NULL CHECK (start_lng BETWEEN -180 AND 180),
  start_date          DATE NOT NULL,
  end_date            DATE NOT NULL,
  travellers          INTEGER NOT NULL CHECK (travellers >= 1),
  budget              NUMERIC(12,2) NOT NULL CHECK (budget > 0),
  status              VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','saved')),   -- [ADDED]
  route_key           TEXT,                                  -- [ADDED] key into route_cache
  route_summary       JSONB,                                 -- [ADDED] source, totals, legs, per-day distance
  estimate            JSONB,                                 -- [ADDED] expense breakdown and assumptions
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT trips_dates_valid CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS trips_user_idx ON trips (user_id, start_date);

CREATE TABLE IF NOT EXISTS trip_destinations (                                 -- [ADDED] one or more main destinations
  id             SERIAL PRIMARY KEY,
  trip_id        INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  destination_id INTEGER REFERENCES destinations(id) ON DELETE SET NULL,
  name           VARCHAR(120) NOT NULL,
  lat            DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng            DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  position       INTEGER NOT NULL,
  UNIQUE (trip_id, position)
);

CREATE TABLE IF NOT EXISTS trip_places (
  id          SERIAL PRIMARY KEY,
  trip_id     INTEGER NOT NULL REFERENCES trips(id)  ON DELETE CASCADE,
  place_id    INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  visit_day   INTEGER NOT NULL CHECK (visit_day >= 1),
  sequence_no INTEGER NOT NULL CHECK (sequence_no >= 1),
  UNIQUE (trip_id, place_id)
);
CREATE INDEX IF NOT EXISTS trip_places_trip_idx ON trip_places (trip_id, visit_day, sequence_no);

-- ---------------------------------------------------------------- community
CREATE TABLE IF NOT EXISTS community_posts (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  place_id   INTEGER NOT NULL REFERENCES places(id) ON DELETE RESTRICT,   -- location is mandatory
  caption    VARCHAR(1000),                                               -- optional
  is_seed    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posts_created_idx ON community_posts (created_at DESC);
CREATE INDEX IF NOT EXISTS posts_place_idx   ON community_posts (place_id);
CREATE INDEX IF NOT EXISTS posts_user_idx    ON community_posts (user_id);

CREATE TABLE IF NOT EXISTS post_images (
  id        SERIAL PRIMARY KEY,
  post_id   INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  position  INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS post_images_post_idx ON post_images (post_id, position);

CREATE TABLE IF NOT EXISTS post_likes (
  id      SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (post_id, user_id)
);

-- ---------------------------------------------------------------- companions
CREATE TABLE IF NOT EXISTS companion_searches (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  destinations TEXT[]  NOT NULL CHECK (cardinality(destinations) >= 1),
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  status       VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','found','stopped')),
  travel_style VARCHAR(20) CHECK (travel_style IS NULL OR travel_style IN ('budget','balanced','comfort')),   -- [ADDED] preferences
  interests    TEXT[]  NOT NULL DEFAULT '{}',
  notes        VARCHAR(300),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT searches_dates_valid CHECK (end_date >= start_date),
  -- A user's ACTIVE searches may never overlap in time (SRS 2.2.5, 2.5).
  CONSTRAINT searches_no_overlap EXCLUDE USING gist (
    user_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (status = 'active')
);
CREATE INDEX IF NOT EXISTS searches_active_idx ON companion_searches (status, start_date, end_date);

CREATE TABLE IF NOT EXISTS connections (
  id                 SERIAL PRIMARY KEY,
  sender_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_search_id   INTEGER REFERENCES companion_searches(id) ON DELETE SET NULL,
  receiver_search_id INTEGER REFERENCES companion_searches(id) ON DELETE SET NULL,
  status             VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at       TIMESTAMPTZ,
  CONSTRAINT connections_not_self CHECK (sender_id <> receiver_id)
);
-- one live (pending/accepted) connection per pair of users
CREATE UNIQUE INDEX IF NOT EXISTS connections_pair_live ON connections (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id))
  WHERE status IN ('pending','accepted');
CREATE INDEX IF NOT EXISTS connections_receiver_idx ON connections (receiver_id, status);
CREATE INDEX IF NOT EXISTS connections_sender_idx   ON connections (sender_id, status);

CREATE TABLE IF NOT EXISTS messages (
  id            SERIAL PRIMARY KEY,
  connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  sender_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body          VARCHAR(2000) NOT NULL CHECK (length(btrim(body)) > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS messages_conn_idx ON messages (connection_id, id);

-- ---------------------------------------------------------------- notifications, safety
CREATE TABLE IF NOT EXISTS notifications (
  id                SERIAL PRIMARY KEY,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type              VARCHAR(20) NOT NULL CHECK (type IN ('match','request','accepted','message','system')),
  message           VARCHAR(300) NOT NULL,
  link              VARCHAR(200),
  search_id         INTEGER REFERENCES companion_searches(id) ON DELETE CASCADE,   -- which search it belongs to
  related_search_id INTEGER REFERENCES companion_searches(id) ON DELETE CASCADE,
  is_read           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, is_read, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_match_once ON notifications (user_id, search_id, related_search_id) WHERE type = 'match';

CREATE TABLE IF NOT EXISTS user_blocks (                                       -- [ADDED]
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id               SERIAL PRIMARY KEY,
  reporter_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  post_id          INTEGER REFERENCES community_posts(id) ON DELETE SET NULL,     -- [ADDED] report a post
  reason           VARCHAR(40) NOT NULL,
  details          VARCHAR(500),
  status           VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolution       VARCHAR(300),
  handled_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reported_user_id IS NOT NULL OR post_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status, created_at DESC);

-- ---------------------------------------------------------------- external-service caches
CREATE TABLE IF NOT EXISTS geocode_cache (                                     -- [ADDED]
  query_key  TEXT PRIMARY KEY,                -- provider + normalised query text
  provider   VARCHAR(30) NOT NULL,
  results    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS route_cache (                                       -- [ADDED]
  route_key  TEXT PRIMARY KEY,                -- provider + rounded coordinate sequence
  provider   VARCHAR(30) NOT NULL,
  result     JSONB NOT NULL,                  -- distance, duration, legs, geometry
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_usage (                                         -- [ADDED] free-plan quota counter
  provider TEXT NOT NULL,
  kind     TEXT NOT NULL,                     -- 'geocode' | 'directions'
  day      DATE NOT NULL DEFAULT CURRENT_DATE,
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, kind, day)
);
