-- Set once the whole Wyze history has been fetched through the API. NULL makes the next
-- sync go back 400 days instead of a week, so older export rows gain their per-limb data.
ALTER TABLE wyze_auth ADD COLUMN history_synced_at TEXT;
