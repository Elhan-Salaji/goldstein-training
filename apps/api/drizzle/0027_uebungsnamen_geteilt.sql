-- Namen und Typ von Übungen, die in einem für den Nutzer sichtbaren Workout
-- oder einer Routine eines aktiven Kunden vorkommen (#97). Eigene Übungen
-- anderer sieht die Rolle api sonst nicht, Feed und Trainer-Bereich zeigten
-- dann keinen Namen. Die Übungen selbst bleiben unsichtbar (keine Suche,
-- keine Details), es gibt nur Name und Typ heraus.
CREATE FUNCTION app.shared_exercise_labels(wanted uuid[])
  RETURNS TABLE (id uuid, name text, exercise_type text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT e.id,
           coalesce(
             (SELECT t.name FROM public.exercise_translation t WHERE t.exercise_id = e.id AND t.locale = 'de'),
             (SELECT t.name FROM public.exercise_translation t WHERE t.exercise_id = e.id AND t.locale = 'en'),
             ''
           ),
           e.exercise_type::text
    FROM public.exercise e
    WHERE e.id = ANY (wanted)
      AND app.current_user_id() IS NOT NULL
      AND (
        EXISTS (
          SELECT 1 FROM public.workout_exercise we
          JOIN public.workout w ON w.id = we.workout_id
          WHERE we.exercise_id = e.id
            AND we.deleted_at IS NULL AND w.deleted_at IS NULL
            AND (w.user_id = app.current_user_id()
              OR app.can_see_workout(w.user_id, w.visibility::text)
              OR app.is_active_trainer_of(w.user_id))
        )
        OR EXISTS (
          SELECT 1 FROM public.routine_exercise re
          JOIN public.routine r ON r.id = re.routine_id
          WHERE re.exercise_id = e.id
            AND re.deleted_at IS NULL AND r.deleted_at IS NULL
            AND (r.user_id = app.current_user_id() OR app.is_active_trainer_of(r.user_id))
        )
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.shared_exercise_labels(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.shared_exercise_labels(uuid[]) TO api;
