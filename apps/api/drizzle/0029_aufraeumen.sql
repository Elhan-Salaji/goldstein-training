-- Personenbezogene Daten nicht länger halten als nötig (#110, Speicherfristen in
-- der Datenschutzerklärung). Die API ruft die Funktion stündlich auf
-- (src/maintenance.ts).
-- - rate_limit: Zähler gegen das Durchprobieren von Passwörtern, Schlüssel
--   enthält die IP-Adresse. Nach einem Tag weg.
-- - session: abgelaufene Sitzungen mit IP-Adresse und Browser, einen Tag nach Ablauf weg.
-- - verification: abgelaufene Codes für Bestätigung und neues Passwort.
-- - audit_log: Anmeldungen und Aktionen von Admins und Trainern, nach einem Jahr weg.
CREATE FUNCTION app.aufraeumen() RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    DELETE FROM public.rate_limit
      WHERE last_request < (extract(epoch FROM now() - interval '1 day') * 1000)::bigint;
    DELETE FROM public.session WHERE expires_at < now() - interval '1 day';
    DELETE FROM public.verification WHERE expires_at < now() - interval '1 day';
    DELETE FROM public.audit_log WHERE at < now() - interval '1 year';
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.aufraeumen() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.aufraeumen() TO api;
