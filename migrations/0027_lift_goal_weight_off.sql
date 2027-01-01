-- What the user trains for: 'strength' | 'muscle' | 'endurance' | 'general'; NULL = not set.
-- Used by the gym coach, and for the rep range of exercises without a target of their own.
ALTER TABLE settings ADD COLUMN lift_goal TEXT;
-- Free text for the gym coach ("bring up my shoulders").
ALTER TABLE settings ADD COLUMN lift_notes TEXT;

-- 1 = the weight on this machine felt off that day, so its numbers don't compare with the
-- same exercise elsewhere: left out of strength trends and records, and only compared with
-- other sets marked the same way.
ALTER TABLE workout_exercises ADD COLUMN weight_off INTEGER NOT NULL DEFAULT 0;
