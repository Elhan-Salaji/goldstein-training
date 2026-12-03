-- Einwilligungen: nur widerrufen, nichts anderes ändern, nie löschen.
REVOKE UPDATE, DELETE ON "consent" FROM api;
--> statement-breakpoint
GRANT UPDATE (revoked_at) ON "consent" TO api;
--> statement-breakpoint

-- Verknüpfungen: nur Status und Zeitpunkte ändern, nie löschen.
REVOKE UPDATE, DELETE ON "trainer_client_link" FROM api;
--> statement-breakpoint
GRANT UPDATE (status, decided_at, ended_at) ON "trainer_client_link" TO api;
--> statement-breakpoint

-- Trainer-Feedback wird nicht bearbeitet, nur gelöscht und neu geschrieben.
REVOKE UPDATE ON "trainer_feedback" FROM api;
--> statement-breakpoint

-- Erlaubte Statuswechsel und wer sie auslösen darf.
CREATE FUNCTION app.check_link_transition() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  actor uuid := app.current_user_id();
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'requested' AND NEW.status IN ('active', 'declined') AND actor = OLD.trainer_id THEN
    NEW.decided_at := now();
  ELSIF OLD.status = 'requested' AND NEW.status = 'ended' AND actor = OLD.client_id THEN
    NEW.ended_at := now();
  ELSIF OLD.status = 'active' AND NEW.status = 'ended' AND actor IN (OLD.trainer_id, OLD.client_id) THEN
    NEW.ended_at := now();
  ELSE
    RAISE EXCEPTION 'Statuswechsel % -> % nicht erlaubt', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER trainer_client_link_status BEFORE UPDATE ON "trainer_client_link"
  FOR EACH ROW EXECUTE FUNCTION app.check_link_transition();
--> statement-breakpoint
CREATE TRIGGER body_measurement_sync BEFORE INSERT OR UPDATE ON "body_measurement"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
