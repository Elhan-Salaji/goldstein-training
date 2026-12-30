-- Kontolöschung muss immer gelingen (ADR 0019). Zeigen Routinen, Workouts oder
-- Rekorde anderer auf eigene Übungen der Person, scheiterte sie an den
-- Fremdschlüsseln. Solche Übungen bleiben verwaist zurück: ohne Besitzer, für
-- niemanden lesbar, nur Name und Typ über app.shared_exercise_labels und
-- app.own_exercise_types. Alle anderen löscht die Kaskade wie bisher.
ALTER TABLE "exercise" DROP CONSTRAINT "exercise_eigentuemer";--> statement-breakpoint
ALTER TABLE "exercise" ADD COLUMN "orphaned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_verwaist" CHECK (orphaned_at is null or (source = 'user' and status = 'hidden' and deleted_at is not null));--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_eigentuemer" CHECK ((owner_id is not null) = (source = 'user' and orphaned_at is null));--> statement-breakpoint
ALTER POLICY "uebung_lesen" ON "exercise" TO api USING ((owner_id is null and status = 'active' and app.current_user_id() is not null)
        or owner_id = app.current_user_id() or (orphaned_at is null and app.has_role('admin')));--> statement-breakpoint
ALTER POLICY "uebung_anlegen" ON "exercise" TO api WITH CHECK ((source = 'user' and owner_id = app.current_user_id())
        or (owner_id is null and orphaned_at is null and app.has_role('admin')));--> statement-breakpoint
ALTER POLICY "uebung_aendern" ON "exercise" TO api USING (owner_id = app.current_user_id() or (owner_id is null and orphaned_at is null and app.has_role('admin'))) WITH CHECK ((source = 'user' and owner_id = app.current_user_id())
        or (owner_id is null and orphaned_at is null and app.has_role('admin')));--> statement-breakpoint
ALTER POLICY "uebung_loeschen" ON "exercise" TO api USING (owner_id = app.current_user_id() or (owner_id is null and orphaned_at is null and app.has_role('admin')));--> statement-breakpoint
-- Als Trigger, damit jeder Löschweg ihn nimmt (Route, Aufräumen, von Hand) und
-- alles in derselben Transaktion wie das Löschen passiert.
CREATE FUNCTION app.detach_before_user_delete() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
DECLARE
  kept uuid[];
BEGIN
  -- Sperrt gegen neue Verweise, bis die Löschung abgeschlossen ist.
  PERFORM 1 FROM public.exercise WHERE owner_id = OLD.id FOR UPDATE;

  WITH orphaned AS (
    UPDATE public.exercise e
    SET owner_id = NULL, orphaned_at = now(), status = 'hidden',
        deleted_at = coalesce(e.deleted_at, now()), updated_at = now(),
        license_author = NULL, license_url = NULL
    WHERE e.owner_id = OLD.id
      AND (
        EXISTS (SELECT 1 FROM public.routine_exercise x
                WHERE x.exercise_id = e.id AND x.user_id <> OLD.id)
        OR EXISTS (SELECT 1 FROM public.workout_exercise x
                   WHERE x.exercise_id = e.id AND x.user_id <> OLD.id)
        OR EXISTS (SELECT 1 FROM public.personal_record x
                   WHERE x.exercise_id = e.id AND x.user_id <> OLD.id)
      )
    RETURNING e.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO kept FROM orphaned;

  -- Anleitung und Bilder sind nur für die Person selbst gedacht.
  UPDATE public.exercise_translation
  SET instructions = '', license_author = NULL
  WHERE exercise_id = ANY (kept);
  DELETE FROM public.exercise_media WHERE exercise_id = ANY (kept);
  DELETE FROM public.exercise_favorite WHERE exercise_id = ANY (kept);

  -- Ohne Fremdschlüssel, sonst bliebe die Kennung stehen.
  UPDATE public.feature_flag SET updated_by = NULL WHERE updated_by = OLD.id;
  RETURN OLD;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.detach_before_user_delete() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER konto_loeschen_vorbereiten BEFORE DELETE ON "user"
  FOR EACH ROW EXECUTE FUNCTION app.detach_before_user_delete();

--> statement-breakpoint
-- Zeigt auf eine verwaiste Übung niemand mehr, geht auch die Restzeile. Je
-- Anweisung, also erst nachdem die Kaskade alle Verweise entfernt hat.
CREATE FUNCTION app.drop_unused_orphans() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  DELETE FROM public.exercise e
  WHERE e.orphaned_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.routine_exercise x WHERE x.exercise_id = e.id)
    AND NOT EXISTS (SELECT 1 FROM public.workout_exercise x WHERE x.exercise_id = e.id)
    AND NOT EXISTS (SELECT 1 FROM public.personal_record x WHERE x.exercise_id = e.id);
  RETURN NULL;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.drop_unused_orphans() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER konto_loeschen_nachraeumen AFTER DELETE ON "user"
  FOR EACH STATEMENT EXECUTE FUNCTION app.drop_unused_orphans();
