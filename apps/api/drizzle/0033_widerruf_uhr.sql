-- Widerruf nie vor der Erteilung (#132). Den Zeitpunkt setzt weiter nur die
-- Datenbank (0018, Nachweis nach Art. 7 DSGVO). Springt die Uhr des Servers
-- zwischen Erteilung und Widerruf zurück, etwa bei einer Zeitkorrektur nach dem
-- Start, lag now() vor granted_at. Der Check widerruf_nach_erteilung schlug
-- dann fehl und der Widerruf (auch das Beenden einer Trainer-Freigabe) endete
-- mit einem Fehler.
CREATE OR REPLACE FUNCTION app.set_consent_times() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.granted_at := now();
    NEW.revoked_at := NULL;
  ELSIF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    NEW.revoked_at := greatest(now(), OLD.granted_at);
  END IF;
  RETURN NEW;
END
$$;
