-- Whoop developer API sync (OAuth + webhooks + nightly reconcile).
-- API rows land in whoop_data shaped like the CSV export rows, so existing
-- readers (insights, calories burned) work unchanged; `source` says which path wrote them.
ALTER TABLE whoop_data ADD COLUMN source TEXT NOT NULL DEFAULT 'csv';  -- 'csv' | 'api'
CREATE INDEX idx_whoop_data_file_occurred ON whoop_data (file, occurred_at);

-- The one Whoop connection (id = 1). Tokens are AES-GCM encrypted with WHOOP_TOKEN_KEY.
CREATE TABLE whoop_auth (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  access_token_enc  TEXT NOT NULL,
  refresh_token_enc TEXT,
  expires_at        TEXT NOT NULL,     -- ISO; access token expiry
  scope             TEXT,
  whoop_user_id     INTEGER,
  connected_at      TEXT NOT NULL,
  last_sync_at      TEXT,
  last_sync_error   TEXT,
  refresh_lock_until TEXT              -- ISO; only one token refresh at a time
);

-- OAuth `state` values, single use, short-lived.
CREATE TABLE whoop_oauth_state (
  state      TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
