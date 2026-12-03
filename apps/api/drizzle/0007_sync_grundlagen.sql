-- Offline-Synchronisation (ADR 0008): eine Sequenz für alle Tabellen.
-- Clients holen "alles mit server_seq > zuletzt gesehen".
CREATE SEQUENCE app.sync_seq AS bigint;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE app.sync_seq TO api;
--> statement-breakpoint
-- Setzt bei jedem Schreiben eine neue Sequenznummer und updated_at.
CREATE FUNCTION app.touch_sync() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  NEW.server_seq := nextval('app.sync_seq');
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
