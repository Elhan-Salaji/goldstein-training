-- Hilfsfunktionen für Policies. SECURITY DEFINER, weil sie Tabellen lesen,
-- die der aufrufende Nutzer selbst nicht vollständig sehen darf
-- (Rollen anderer Nutzer, Einwilligungen des Kunden). plpgsql, weil die
-- Tabellen erst in der nächsten Migration entstehen.

-- Hat der angemeldete Nutzer eine nicht widerrufene Einwilligung für diesen Zweck?
CREATE FUNCTION app.has_consent(wanted text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.consent
    WHERE user_id = app.current_user_id() AND purpose::text = wanted AND revoked_at IS NULL
  );
END
$$;
--> statement-breakpoint

-- Gehört diese Einwilligung dem angemeldeten Nutzer, passt der Zweck und gilt sie noch?
CREATE FUNCTION app.owns_active_consent(consent uuid, wanted text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.consent c
    WHERE c.id = consent AND c.user_id = app.current_user_id()
      AND c.purpose::text = wanted AND c.revoked_at IS NULL
  );
END
$$;
--> statement-breakpoint

-- Hat ein beliebiger Nutzer diese Rolle? (z. B. ob jemand Trainer ist)
CREATE FUNCTION app.user_has_role(who uuid, wanted text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.user_role WHERE user_id = who AND role::text = wanted);
END
$$;
--> statement-breakpoint

-- Darf der angemeldete Nutzer als Trainer die Daten dieses Kunden sehen?
-- Nur bei aktiver Verknüpfung, solange der Nutzer Trainer ist und die
-- Einwilligung trainer_sharing des Kunden nicht widerrufen wurde.
CREATE FUNCTION app.is_active_trainer_of(client uuid) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.trainer_client_link l
    JOIN public.consent c ON c.id = l.consent_id
    WHERE l.trainer_id = app.current_user_id()
      AND l.client_id = client
      AND l.status = 'active'
      AND c.revoked_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.user_role r
        WHERE r.user_id = l.trainer_id AND r.role = 'trainer'
      )
  );
END
$$;
