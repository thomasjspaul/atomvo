-- Wyze scale sync through the Wyze app's own (unofficial) cloud API.
-- Readings land in `weights` with source 'wyze_scale', the same rows the .xlsx
-- export fills, so the two paths update each other instead of duplicating.

-- The one Wyze connection (id = 1). Tokens are AES-GCM encrypted with WYZE_TOKEN_KEY.
-- The account password is never stored.
CREATE TABLE wyze_auth (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  access_token_enc   TEXT NOT NULL,
  refresh_token_enc  TEXT,              -- NULL once Wyze rejects it: log in again
  expires_at         TEXT NOT NULL,     -- ISO; when to renew the access token
  wyze_user_id       TEXT NOT NULL,     -- whose readings to fetch (a scale can have several people)
  phone_id           TEXT NOT NULL,     -- random install id the API expects, kept stable
  connected_at       TEXT NOT NULL,
  last_sync_at       TEXT,
  last_sync_error    TEXT,
  refresh_lock_until TEXT               -- ISO; only one token refresh at a time
);
