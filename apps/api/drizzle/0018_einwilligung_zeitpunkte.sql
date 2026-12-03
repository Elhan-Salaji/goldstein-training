-- Zeitpunkte von Einwilligungen setzt nur die Datenbank. Werte vom Client
-- (andere Uhr, Manipulation) werden überschrieben. Das ist Teil des Nachweises
-- nach Art. 7 Abs. 1 DSGVO.
CREATE FUNCTION app.set_consent_times() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.granted_at := now();
    NEW.revoked_at := NULL;
  ELSIF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    NEW.revoked_at := now();
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER consent_zeitpunkte BEFORE INSERT OR UPDATE ON "consent"
  FOR EACH ROW EXECUTE FUNCTION app.set_consent_times();
