-- Opening page: which tab "/" opens. 'food' | 'gym' | 'favourites' | 'progress' | 'memory'
ALTER TABLE settings ADD COLUMN start_page TEXT NOT NULL DEFAULT 'food';

-- Units a workout is logged in ('imperial' | 'metric'); NULL = the Settings units.
-- Weights are always stored in kg, so this only changes what's shown and typed.
ALTER TABLE workout_sessions ADD COLUMN units TEXT;

-- Name of the baseline a workout was started from, copied at the start so it survives
-- the baseline being renamed or deleted later.
ALTER TABLE workout_sessions ADD COLUMN template_name TEXT;
UPDATE workout_sessions
   SET template_name = (SELECT t.name FROM workout_templates t WHERE t.id = workout_sessions.template_id)
 WHERE template_id IS NOT NULL;

-- A catalog entry that duplicates another points at the one to use instead: it's no longer
-- offered when adding exercises, and logging it by name or id lands on the kept entry.
ALTER TABLE exercise_catalog ADD COLUMN merged_into TEXT;

-- Pairs the user said are different exercises, so they aren't suggested as duplicates again.
CREATE TABLE exercise_distinct (
  pair_key   TEXT PRIMARY KEY,   -- the two norm_names, sorted, joined with '|'
  created_at TEXT NOT NULL
);

-- Read-only share links to the gym log. The token is the only credential.
CREATE TABLE share_links (
  token          TEXT PRIMARY KEY,
  created_at     TEXT NOT NULL,
  revoked_at     TEXT,
  last_viewed_at TEXT,
  view_count     INTEGER NOT NULL DEFAULT 0
);
