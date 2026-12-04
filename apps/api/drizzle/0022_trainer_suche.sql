-- Trainer-Verbindung (#93). Die Rolle api sieht vom Nutzer sonst nur die eigene Zeile.
-- Trainer finden: nur Konten mit Rolle trainer, damit sich über die Suche keine
-- anderen Adressen ausforschen lassen. Gibt Name und ID zurück, nie mehr.
CREATE FUNCTION app.find_trainer(wanted_email text) RETURNS TABLE (id uuid, name text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN QUERY
    SELECT u.id, u.name FROM public."user" u
    WHERE lower(u.email) = lower(wanted_email)
      AND EXISTS (SELECT 1 FROM public.user_role r WHERE r.user_id = u.id AND r.role = 'trainer');
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.find_trainer(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.find_trainer(text) TO api;
