-- Übungen, die der Kunde oder sein neuer Trainer nicht sieht, die aber in
-- Routinen oder Workouts stecken (Übung eines früheren Trainers, gelöschtes
-- Konto, gelöscht, ausgeblendet). Jede Funktion gibt nur so viel heraus, wie ihr
-- Zweck braucht, und nur über Daten, die der Aufrufer ohnehin lesen darf.
-- SECURITY DEFINER, weil die Übungszeile selbst unsichtbar bleiben soll.

-- Für den Offline-Speicher der App: nur eigene Routinen und Workouts.
CREATE FUNCTION app.own_exercise_infos(wanted uuid[])
  RETURNS TABLE (id uuid, source text, name text, exercise_type text,
    primary_muscles smallint[], secondary_muscles smallint[])
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT e.id, e.source::text,
      coalesce(
        (SELECT t.name FROM public.exercise_translation t WHERE t.exercise_id = e.id AND t.locale = 'de'),
        (SELECT t.name FROM public.exercise_translation t WHERE t.exercise_id = e.id AND t.locale = 'en'),
        ''
      ),
      e.exercise_type::text,
      ARRAY(SELECT m.muscle_id FROM public.exercise_muscle m
            WHERE m.exercise_id = e.id AND m.role = 'primary' ORDER BY m.muscle_id),
      ARRAY(SELECT m.muscle_id FROM public.exercise_muscle m
            WHERE m.exercise_id = e.id AND m.role = 'secondary' ORDER BY m.muscle_id)
    FROM public.exercise e
    WHERE e.id = ANY (wanted)
      AND (
        EXISTS (SELECT 1 FROM public.routine_exercise x
                WHERE x.exercise_id = e.id AND x.user_id = app.current_user_id())
        OR EXISTS (SELECT 1 FROM public.workout_exercise x
                   WHERE x.exercise_id = e.id AND x.user_id = app.current_user_id())
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.own_exercise_infos(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.own_exercise_infos(uuid[]) TO api;
--> statement-breakpoint
-- Für die Muskel-Auswertung des Nutzers selbst oder seines Trainers.
CREATE FUNCTION app.used_exercise_muscles(of_user uuid)
  RETURNS TABLE (exercise_id uuid, muscle_id smallint, role text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT m.exercise_id, m.muscle_id, m.role::text
    FROM public.exercise_muscle m
    WHERE (of_user = app.current_user_id() OR app.is_active_trainer_of(of_user))
      AND m.exercise_id IN (
        SELECT x.exercise_id FROM public.workout_exercise x WHERE x.user_id = of_user
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.used_exercise_muscles(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.used_exercise_muscles(uuid) TO api;
--> statement-breakpoint
-- Was in einer Routine steht, bleibt beim Speichern zulässig.
CREATE FUNCTION app.routine_exercise_types(wanted_routine uuid)
  RETURNS TABLE (id uuid, exercise_type text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT e.id, e.exercise_type::text
    FROM public.routine_exercise x
    JOIN public.exercise e ON e.id = x.exercise_id
    WHERE x.routine_id = wanted_routine AND x.deleted_at IS NULL
      AND (x.user_id = app.current_user_id() OR app.is_active_trainer_of(x.user_id))
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.routine_exercise_types(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.routine_exercise_types(uuid) TO api;
--> statement-breakpoint
-- Für die Policies, auch mit Löschmarke: Beim Speichern markiert die API die
-- alten Zeilen, bevor sie die neuen einfügt.
CREATE FUNCTION app.routine_has_exercise(wanted_routine uuid, wanted_exercise uuid)
  RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.routine_exercise x
      WHERE x.routine_id = wanted_routine AND x.exercise_id = wanted_exercise
        AND (x.user_id = app.current_user_id() OR app.is_active_trainer_of(x.user_id))
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.routine_has_exercise(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.routine_has_exercise(uuid, uuid) TO api;
--> statement-breakpoint
CREATE POLICY "routine_uebung_einfuegen" ON "routine_exercise" AS RESTRICTIVE FOR INSERT TO "api" WITH CHECK (user_id = app.current_user_id() or exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id])) or app.routine_has_exercise(routine_id, exercise_id));--> statement-breakpoint
ALTER POLICY "routine_uebung_trainer_bearbeiten" ON "routine_exercise" TO api USING (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id())) WITH CHECK (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id()) and (deleted_at is not null or exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id])) or app.routine_has_exercise(routine_id, exercise_id)));
--> statement-breakpoint
-- Sonst ließe sich in einer gelöschten Zeile eine beliebige Übung eintragen. Die
-- API tauscht nie die Übung einer Zeile, sie legt neue Zeilen an.
CREATE FUNCTION app.keep_routine_exercise_id() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM app.current_user_id()
    AND NEW.exercise_id IS DISTINCT FROM OLD.exercise_id THEN
    RAISE EXCEPTION 'Die Übung einer Routinen-Zeile ist fest'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER routine_uebung_fest BEFORE UPDATE OF exercise_id ON routine_exercise
  FOR EACH ROW WHEN (app.current_user_id() IS NOT NULL)
  EXECUTE FUNCTION app.keep_routine_exercise_id();
