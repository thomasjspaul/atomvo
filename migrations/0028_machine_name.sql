-- Optional name for a machine whose weight feels off ("leg room, far corner"), so each such
-- machine keeps its own "last time". Only set when weight_off = 1.
ALTER TABLE workout_exercises ADD COLUMN machine TEXT;
