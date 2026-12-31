-- Aufräumen in Blöcken (#315): Ein Aufruf löscht je Art höchstens block Zeilen
-- und meldet, ob noch etwas übrig sein kann. maintenance.ts ruft wiederholt auf,
-- jeder Aufruf ist eine eigene Transaktion. So bleiben Sync-Sperren (eine je
-- Konto) und Zeilensperren klein. Ohne Argument aufrufbar wie bisher.
DROP FUNCTION app.aufraeumen();
--> statement-breakpoint
CREATE FUNCTION app.aufraeumen(block integer DEFAULT 500) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
DECLARE
  doomed uuid[];
  lock_key bigint;
  removed integer;
  more boolean;
BEGIN
  -- Konten, deren E-Mail-Adresse nach 7 Tagen nicht bestätigt ist (0031).
  doomed := ARRAY(
    SELECT u.id FROM public."user" u
    WHERE u.email_verified = false
      AND u.created_at < now() - interval '7 days'
      AND NOT EXISTS (SELECT 1 FROM public.session s
        WHERE s.user_id = u.id AND s.expires_at >= now() - interval '1 day')
    ORDER BY u.created_at, u.id
    LIMIT block
  );
  more := cardinality(doomed) >= block;

  -- Zuerst die Sync-Sperren, aufsteigend nach Schlüssel, dann Zeilen (ADR 0019).
  FOR lock_key IN SELECT app.sync_lock_key(d.id) FROM unnest(doomed) AS d(id) ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(lock_key);
  END LOOP;

  DELETE FROM public.rate_limit WHERE id IN (
    SELECT id FROM public.rate_limit
    WHERE last_request < (extract(epoch FROM now() - interval '1 day') * 1000)::bigint
    LIMIT block);
  GET DIAGNOSTICS removed = ROW_COUNT;
  more := more OR removed >= block;

  DELETE FROM public.session WHERE id IN (
    SELECT id FROM public.session WHERE expires_at < now() - interval '1 day' LIMIT block);
  GET DIAGNOSTICS removed = ROW_COUNT;
  more := more OR removed >= block;

  DELETE FROM public.verification WHERE id IN (
    SELECT id FROM public.verification WHERE expires_at < now() - interval '1 day' LIMIT block);
  GET DIAGNOSTICS removed = ROW_COUNT;
  more := more OR removed >= block;

  DELETE FROM public.audit_log WHERE id IN (
    SELECT id FROM public.audit_log WHERE at < now() - interval '1 year' LIMIT block);
  GET DIAGNOSTICS removed = ROW_COUNT;
  more := more OR removed >= block;

  -- Noch einmal geprüft: Die Adresse kann inzwischen bestätigt sein.
  DELETE FROM public."user" u
    WHERE u.id = ANY (doomed)
      AND u.email_verified = false
      AND NOT EXISTS (SELECT 1 FROM public.session s
        WHERE s.user_id = u.id AND s.expires_at >= now() - interval '1 day');
  RETURN more;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.aufraeumen(integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.aufraeumen(integer) TO api;
