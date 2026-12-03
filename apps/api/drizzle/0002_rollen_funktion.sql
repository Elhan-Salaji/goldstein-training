-- Rollenprüfung für Policies. SECURITY DEFINER läuft als Eigentümer (migrator)
-- und liest user_role ohne RLS, sonst würde die Policy von user_role sich
-- selbst aufrufen. plpgsql, weil user_role erst in der nächsten Migration entsteht.
CREATE FUNCTION app.has_role(wanted text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_role
    WHERE user_id = app.current_user_id() AND role::text = wanted
  );
END
$$;
