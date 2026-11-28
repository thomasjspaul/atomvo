-- Muscle-based baseline slots ("Upper chest · Incline press") that become a
-- concrete exercise only when the workout is done.
-- workout_template_items.slot_json is set on a slot's primary row:
-- JSON {targets: string[], movements: string[]} (ids from shared/muscles.ts).
-- That row's name is the slot label and its norm_name is '' so it never threads
-- into exercise history or renames; the slot's other rows (same group_key) are
-- the user's suggested exercises.
ALTER TABLE workout_template_items ADD COLUMN slot_json TEXT;

-- A session exercise seeded from a muscle slot keeps the slot (label + criteria)
-- in slot_json and the template group_key in slot_key, so "last time you picked"
-- can be looked up. slot_pending = 1 until an exercise is chosen; while pending
-- the row's name is the label, its norm_name is '' and it can't take sets.
ALTER TABLE workout_exercises ADD COLUMN slot_json TEXT;
ALTER TABLE workout_exercises ADD COLUMN slot_key TEXT;
ALTER TABLE workout_exercises ADD COLUMN slot_pending INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_workout_exercises_slot_key ON workout_exercises (slot_key);
