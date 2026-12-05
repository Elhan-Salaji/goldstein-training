-- Wie 0029, zusätzlich (#120): Konten, deren E-Mail-Adresse nie bestätigt wurde,
-- nach 7 Tagen löschen. Ohne Bestätigung gibt es keine Anmeldung, also auch
-- keine Daten. Zur Sicherheit bleibt ein Konto mit laufender Sitzung stehen.
CREATE OR REPLACE FUNCTION app.aufraeumen() RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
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
