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
-- Sperrreihenfolge (ADR 0019): erst alle betroffenen Sync-Sperren, aufsteigend
-- nach Schlüssel, erst danach Zeilensperren, Trigger und Kaskaden. Betroffen
-- sind das Konto selbst und alle, deren Sync-Zeilen die Löschung ändert: Kunden
-- verlieren den Zuweiser ihrer Routinen. Die API ruft die Funktion als erste
-- Anweisung der Löschtransaktion auf. Jeder andere Löschweg muss das ebenso tun:
-- Der Trigger unten läuft erst, wenn die Nutzerzeile schon gesperrt ist.
CREATE FUNCTION app.lock_for_account_deletion(account uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
DECLARE
  lock_key bigint;
BEGIN
  FOR lock_key IN
    SELECT app.sync_lock_key(affected.id)
    FROM (
      SELECT account AS id
      -- Auch Kunden ohne Routine: Sonst käme eine gleichzeitige erste Zuweisung dazu.
      UNION SELECT l.client_id FROM public.trainer_client_link l WHERE l.trainer_id = account
      UNION SELECT r.user_id FROM public.routine r WHERE r.assigned_by_trainer_id = account
      UNION SELECT r.user_id FROM public.routine r
        JOIN public.routine source ON source.id = r.source_routine_id
        WHERE source.user_id = account
    ) affected
    ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(lock_key);
  END LOOP;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.lock_for_account_deletion(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.lock_for_account_deletion(uuid) TO auth;
--> statement-breakpoint
-- Als Trigger, damit er bei jedem Löschweg läuft (Route, Aufräumen, von Hand) und
-- alles in derselben Transaktion wie das Löschen passiert.
CREATE FUNCTION app.detach_before_user_delete() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
DECLARE
  kept uuid[];
BEGIN
  -- Netz für Wege, die nicht vorab gesperrt haben. Die Reihenfolge aus ADR 0019
  -- stellt das nicht her, die Zeile ist hier schon gesperrt.
  PERFORM app.lock_for_account_deletion(OLD.id);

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

  -- Einmal-Token der Anmeldung (etwa „Gerät vertrauen“ bei Zwei-Faktor) tragen
  -- die Kennung und liefen sonst bis zu 30 Tage weiter.
  DELETE FROM public.verification
  WHERE position(OLD.id::text IN value) > 0 OR position(OLD.id::text IN identifier) > 0;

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
--> statement-breakpoint
-- Wie 0031, zuerst die Sync-Sperren der unbestätigten Konten, aufsteigend nach
-- Schlüssel (ADR 0019).
CREATE OR REPLACE FUNCTION app.aufraeumen() RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT pg_advisory_xact_lock(doomed.lock_key)
    FROM (
      SELECT app.sync_lock_key(u.id) AS lock_key FROM public."user" u
      WHERE u.email_verified = false
        AND u.created_at < now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM public.session s
          WHERE s.user_id = u.id AND s.expires_at >= now() - interval '1 day')
      ORDER BY 1
    ) doomed;
    DELETE FROM public.rate_limit
      WHERE last_request < (extract(epoch FROM now() - interval '1 day') * 1000)::bigint;
    DELETE FROM public.session WHERE expires_at < now() - interval '1 day';
    DELETE FROM public.verification WHERE expires_at < now() - interval '1 day';
    DELETE FROM public.audit_log WHERE at < now() - interval '1 year';
    DELETE FROM public."user" u
      WHERE u.email_verified = false
        AND u.created_at < now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM public.session s WHERE s.user_id = u.id);
  $$;
