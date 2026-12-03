-- Sync-Trigger: server_seq und updated_at bei jedem Schreiben.
CREATE TRIGGER routine_folder_sync BEFORE INSERT OR UPDATE ON "routine_folder"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER routine_sync BEFORE INSERT OR UPDATE ON "routine"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER routine_exercise_sync BEFORE INSERT OR UPDATE ON "routine_exercise"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER routine_set_sync BEFORE INSERT OR UPDATE ON "routine_set"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER workout_sync BEFORE INSERT OR UPDATE ON "workout"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER workout_exercise_sync BEFORE INSERT OR UPDATE ON "workout_exercise"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
CREATE TRIGGER workout_set_sync BEFORE INSERT OR UPDATE ON "workout_set"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
--> statement-breakpoint
-- Messgrößen. Neue Messgröße = neue Zeile, keine Migration der Satztabellen.
INSERT INTO metric_definition (key, unit_dimension, value_type, min_value, max_value) VALUES
  ('weight_kg', 'mass', 'decimal', 0, 1000),
  ('assist_kg', 'mass', 'decimal', 0, 500),
  ('reps', 'count', 'integer', 0, 1000),
  ('duration_s', 'time', 'integer', 0, 86400),
  ('distance_m', 'length', 'decimal', 0, 1000000),
  ('rpe', 'scale', 'decimal', 1, 10);
--> statement-breakpoint
-- Welche Felder ein Übungstyp zeigt, in dieser Reihenfolge.
INSERT INTO exercise_type_metric (exercise_type, metric_key, required, position) VALUES
  ('weight_reps', 'weight_kg', true, 1),
  ('weight_reps', 'reps', true, 2),
  ('weight_reps', 'rpe', false, 3),
  ('bodyweight_reps', 'reps', true, 1),
  ('bodyweight_reps', 'rpe', false, 2),
  ('assisted_bodyweight', 'assist_kg', true, 1),
  ('assisted_bodyweight', 'reps', true, 2),
  ('weighted_bodyweight', 'weight_kg', true, 1),
  ('weighted_bodyweight', 'reps', true, 2),
  ('duration', 'duration_s', true, 1),
  ('distance_duration', 'distance_m', true, 1),
  ('distance_duration', 'duration_s', true, 2),
  ('weight_distance', 'weight_kg', true, 1),
  ('weight_distance', 'distance_m', true, 2);
