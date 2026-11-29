-- 1. AI-assigned sub-group / movement tags for exercises the name rules in
--    shared/muscles.ts can't place (custom and AI-added exercises). Filled by
--    exercise enrichment. targets_json = JSON string[] of sub-group ids
--    ('[]' = AI tried and found nothing, so it isn't asked again);
--    movement = one movement id or NULL.
ALTER TABLE exercise_catalog ADD COLUMN targets_json TEXT;
ALTER TABLE exercise_catalog ADD COLUMN movement TEXT;

-- 2. New sub-groups (serratus, hip flexors, neck) and movements (loaded carry,
--    hip flexion, scapular protraction, neck) need catalog exercises.
--    INSERT OR IGNORE: an exercise someone already added keeps its row.
INSERT OR IGNORE INTO exercise_catalog
  (id, canonical_name, norm_name, aliases_json, primary_muscle, equipment, category)
VALUES
  ('seed_push_up_plus', 'Push-Up Plus', 'push up plus', '["scap push up","scapular push up","serratus push up"]', 'shoulders', 'bodyweight', 'isolation'),
  ('seed_cable_serratus_punch', 'Cable Serratus Punch', 'cable serratus punch', '["serratus punch","scap punch"]', 'shoulders', 'cable', 'isolation'),
  ('seed_seated_pike_lift', 'Seated Pike Lift', 'seated pike lift', '["pike compression lift","seated leg lift"]', 'core', 'bodyweight', 'isolation'),
  ('seed_banded_psoas_march', 'Banded Psoas March', 'banded psoas march', '["psoas march","hip flexor march","banded hip flexor march"]', 'core', 'band', 'isolation'),
  ('seed_neck_curl', 'Neck Curl', 'neck curl', '["neck flexion","plate neck curl"]', 'back', 'other', 'isolation'),
  ('seed_neck_extension', 'Neck Extension', 'neck extension', '["plate neck extension","neck harness extension"]', 'back', 'other', 'isolation'),
  ('seed_lateral_neck_flexion', 'Lateral Neck Flexion', 'lateral neck flexion', '["side neck raise","lateral neck raise"]', 'back', 'other', 'isolation'),
  ('seed_chin_tuck', 'Chin Tuck', 'chin tuck', '["deep neck flexor","cervical retraction"]', 'back', 'bodyweight', 'isolation'),
  ('seed_overhead_carry', 'Overhead Carry', 'overhead carry', '["overhead walk","overhead farmers walk"]', 'shoulders', 'dumbbell', 'compound'),
  ('seed_waiter_s_walk', 'Waiter''s Walk', 'waiter s walk', '["waiters walk","waiter walk","waiter carry"]', 'shoulders', 'kettlebell', 'compound'),
  ('seed_front_rack_carry', 'Front Rack Carry', 'front rack carry', '["kettlebell front rack carry","goblet carry"]', 'core', 'kettlebell', 'compound');

-- 3. Leg raises moved from "crunch" to the new "hip flexion" movement, and carries
--    from "plank" to "loaded carry". Saved slots that asked for the old movement
--    get the new one added, so nothing drops out of them.
UPDATE workout_template_items
   SET slot_json = json_set(slot_json, '$.movements',
         json_insert(json_extract(slot_json, '$.movements'), '$[#]', 'hip_flexion'))
 WHERE slot_json IS NOT NULL
   AND EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'core_flexion')
   AND NOT EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'hip_flexion');
UPDATE workout_template_items
   SET slot_json = json_set(slot_json, '$.movements',
         json_insert(json_extract(slot_json, '$.movements'), '$[#]', 'loaded_carry'))
 WHERE slot_json IS NOT NULL
   AND EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'core_hold')
   AND NOT EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'loaded_carry');
UPDATE workout_exercises
   SET slot_json = json_set(slot_json, '$.movements',
         json_insert(json_extract(slot_json, '$.movements'), '$[#]', 'hip_flexion'))
 WHERE slot_json IS NOT NULL
   AND EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'core_flexion')
   AND NOT EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'hip_flexion');
UPDATE workout_exercises
   SET slot_json = json_set(slot_json, '$.movements',
         json_insert(json_extract(slot_json, '$.movements'), '$[#]', 'loaded_carry'))
 WHERE slot_json IS NOT NULL
   AND EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'core_hold')
   AND NOT EXISTS (SELECT 1 FROM json_each(slot_json, '$.movements') WHERE value = 'loaded_carry');
