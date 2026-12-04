-- Offline-Sync (ADR 0008): server_seq entsteht beim Schreiben, sichtbar wird die
-- Zeile aber erst beim Commit. Liest ein Pull dazwischen, könnte er eine Zeile mit
-- kleinerer Nummer überspringen. Deshalb schreibt pro Besitzer nur eine Transaktion
-- gleichzeitig in die Sync-Tabellen, und /sync/pull holt sich dieselbe Sperre,
-- bevor er liest. Gesperrt wird nach dem Besitzer der Zeile: Ändert ein Trainer
-- die Routine eines Kunden, wartet der Pull des Kunden darauf.
CREATE FUNCTION app.sync_lock_key(owner uuid) RETURNS bigint
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT hashtextextended('sync:' || owner::text, 0) $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.sync_lock_key(uuid) TO api;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.touch_sync() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(app.sync_lock_key(NEW.user_id));
  NEW.server_seq := nextval('app.sync_seq');
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
