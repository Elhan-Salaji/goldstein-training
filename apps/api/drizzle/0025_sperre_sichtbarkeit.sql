-- Community-API (#96): Sperren, Sichtbarkeit neuer Workouts.

-- Ist das Konto gesperrt? Für Better Auth (Rolle auth, keine neue Sitzung) und
-- die API (Rolle api, laufende Anfragen). Verrät nur ja oder nein.
CREATE FUNCTION app.is_banned(account uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$ SELECT EXISTS (SELECT 1 FROM public.user_ban WHERE user_id = account) $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.is_banned(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_banned(uuid) TO api, auth;
--> statement-breakpoint

-- Sperren beendet sofort alle Sitzungen (Cookie und Bearer-Token).
CREATE FUNCTION app.end_sessions_on_ban() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  DELETE FROM public.session WHERE user_id = NEW.user_id;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER sperre_sitzungen_beenden AFTER INSERT ON "user_ban"
  FOR EACH ROW EXECUTE FUNCTION app.end_sessions_on_ban();
--> statement-breakpoint

-- Sperren werden angelegt oder aufgehoben, nie geändert.
REVOKE UPDATE ON "user_ban" FROM api;
--> statement-breakpoint

-- Neue Workouts übernehmen die Sichtbarkeit des Profils, ohne Profil bleiben sie
-- privat. Die API setzt beim Anlegen keine Sichtbarkeit, der Standard ist privat.
-- Danach ändert der Nutzer sie pro Workout.
CREATE FUNCTION app.workout_visibility_from_profile() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  IF NEW.visibility = 'private' THEN
    NEW.visibility := COALESCE(
      (SELECT privacy FROM public.profile WHERE user_id = NEW.user_id),
      'private'::visibility
    );
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER workout_sichtbarkeit BEFORE INSERT ON "workout"
  FOR EACH ROW EXECUTE FUNCTION app.workout_visibility_from_profile();
--> statement-breakpoint

-- Zahl der Follower und Gefolgten eines Profils. Die Rolle api sieht sonst nur
-- Follows, an denen sie selbst beteiligt ist. Bei Blockierung nichts.
CREATE FUNCTION app.follow_counts(account uuid) RETURNS TABLE (followers bigint, following bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  IF app.current_user_id() IS NULL OR app.is_blocked_between(account) THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT
    (SELECT count(*) FROM public.follow WHERE followee_id = account AND status = 'accepted'),
    (SELECT count(*) FROM public.follow WHERE follower_id = account AND status = 'accepted');
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.follow_counts(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.follow_counts(uuid) TO api;
--> statement-breakpoint

-- Eigene Blockierungen mit Namen. Profile Blockierter blendet die Policy sonst
-- aus, zum Aufheben braucht der Nutzer aber den Namen.
CREATE FUNCTION app.blocked_people()
  RETURNS TABLE (user_id uuid, username text, display_name text, created_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT b.blocked_id, p.username, p.display_name, b.created_at
    FROM public.block b
    LEFT JOIN public.profile p ON p.user_id = b.blocked_id
    WHERE b.blocker_id = app.current_user_id()
    ORDER BY b.created_at DESC
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.blocked_people() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.blocked_people() TO api;
--> statement-breakpoint

-- Blockieren entfernt neben den Follows auch Likes und Kommentare zwischen
-- beiden, in beide Richtungen. Sonst blieben Kommentare unter den eigenen
-- Workouts stehen, die man nach dem Blockieren weder sieht noch löscht.
CREATE OR REPLACE FUNCTION app.remove_follows_on_block() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  DELETE FROM public.follow
  WHERE (follower_id = NEW.blocker_id AND followee_id = NEW.blocked_id)
     OR (follower_id = NEW.blocked_id AND followee_id = NEW.blocker_id);
  DELETE FROM public.workout_comment c USING public.workout w
  WHERE c.workout_id = w.id
    AND ((c.author_id = NEW.blocked_id AND w.user_id = NEW.blocker_id)
      OR (c.author_id = NEW.blocker_id AND w.user_id = NEW.blocked_id));
  DELETE FROM public.workout_like l USING public.workout w
  WHERE l.workout_id = w.id
    AND ((l.user_id = NEW.blocked_id AND w.user_id = NEW.blocker_id)
      OR (l.user_id = NEW.blocker_id AND w.user_id = NEW.blocked_id));
  RETURN NEW;
END
$$;
