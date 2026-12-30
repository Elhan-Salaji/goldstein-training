-- Eigene Übungen eines Trainers in Routinen des Kunden: Die Einfüge-Policies
-- verlangten eine für den Kunden sichtbare Übung, der Start endete mit einem
-- Fehler. Diese Funktion nennt nur Kennung und Typ, und nur für fremde Übungen,
-- die schon in eigenen Routinen oder Workouts stecken (auch gelöschten, damit
-- der Verlauf speicherbar bleibt). Die Übung selbst bleibt unsichtbar.
-- SECURITY DEFINER, weil sich die Policy sonst selbst abfragen würde.
CREATE FUNCTION app.own_exercise_types(wanted uuid[])
  RETURNS TABLE (id uuid, exercise_type text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT e.id, e.exercise_type::text
    FROM public.exercise e
    WHERE e.id = ANY (wanted)
      AND e.owner_id IS DISTINCT FROM app.current_user_id()
      AND (
        EXISTS (
          SELECT 1 FROM public.routine_exercise re
          WHERE re.exercise_id = e.id AND re.user_id = app.current_user_id()
        )
        OR EXISTS (
          SELECT 1 FROM public.workout_exercise we
          WHERE we.exercise_id = e.id AND we.user_id = app.current_user_id()
        )
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.own_exercise_types(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.own_exercise_types(uuid[]) TO api;
--> statement-breakpoint
ALTER POLICY "routine_uebung_eigentuemer" ON "routine_exercise" TO api USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and (exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id]))));--> statement-breakpoint
ALTER POLICY "workout_uebung_eigentuemer" ON "workout_exercise" TO api USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and (exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id]))));