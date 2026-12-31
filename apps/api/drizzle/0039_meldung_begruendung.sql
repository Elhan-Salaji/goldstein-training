-- Freiwillige Begründung zu einer Meldung (#283, Art. 16 DSA). Die Rechte zum
-- Lesen und Anlegen gelten auch für die neue Spalte. Wer meldet, darf Grund und
-- Begründung der eigenen offenen Meldung ergänzen (Policy und Spaltenrecht).
-- Das alte Image läuft weiter, die Spalte hat einen Standardwert.
ALTER TABLE "report" ADD COLUMN "details" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "meldung_text_laenge" CHECK (char_length(details) <= 1000);--> statement-breakpoint
CREATE POLICY "meldung_ergaenzen" ON "report" AS PERMISSIVE FOR UPDATE TO "api" USING (reporter_id = app.current_user_id() and status = 'open') WITH CHECK (reporter_id = app.current_user_id() and status = 'open');--> statement-breakpoint
GRANT UPDATE (reason, details) ON "report" TO api;
--> statement-breakpoint

-- Spaltenrechte gelten für die ganze Rolle api. Wer nicht Admin ist, darf an einer
-- Meldung nur reason und details ändern, sonst ließe sich die Bearbeitung fälschen.
CREATE FUNCTION app.check_report_update() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  IF current_user = 'api' AND NOT app.has_role('admin')
    AND to_jsonb(NEW) - ARRAY['reason', 'details']
      IS DISTINCT FROM to_jsonb(OLD) - ARRAY['reason', 'details']
  THEN
    RAISE EXCEPTION 'Nur Grund und Begründung lassen sich ergänzen'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER report_ergaenzen BEFORE UPDATE ON "report"
  FOR EACH ROW EXECUTE FUNCTION app.check_report_update();
