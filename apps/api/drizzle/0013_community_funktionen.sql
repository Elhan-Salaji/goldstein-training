-- Hilfsfunktionen für die Community-Policies. SECURITY DEFINER, weil
-- Blockierungen und Follows des Gegenübers sonst unsichtbar wären.

-- Hat einer der beiden den anderen blockiert?
CREATE FUNCTION app.is_blocked_between(other uuid) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.block
    WHERE (blocker_id = app.current_user_id() AND blocked_id = other)
       OR (blocker_id = other AND blocked_id = app.current_user_id())
  );
END
$$;
--> statement-breakpoint

-- Darf der angemeldete Nutzer ein Workout dieses Nutzers mit dieser Sichtbarkeit sehen?
CREATE FUNCTION app.can_see_workout(owner uuid, vis text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
DECLARE
  viewer uuid := app.current_user_id();
BEGIN
  IF viewer IS NULL OR app.is_blocked_between(owner) THEN
    RETURN false;
  END IF;
  IF vis = 'public' THEN
    RETURN true;
  END IF;
  IF vis = 'followers' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.follow
      WHERE follower_id = viewer AND followee_id = owner AND status = 'accepted'
    );
  END IF;
  RETURN false;
END
$$;
