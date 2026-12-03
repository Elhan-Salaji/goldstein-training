-- Folgen: bei öffentlichem Profil sofort angenommen, sonst Anfrage.
CREATE FUNCTION app.set_follow_status() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  NEW.status := CASE
    WHEN EXISTS (SELECT 1 FROM public.profile WHERE user_id = NEW.followee_id AND privacy = 'public')
      THEN 'accepted'::follow_status
    ELSE 'pending'::follow_status
  END;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER follow_status BEFORE INSERT ON "follow"
  FOR EACH ROW EXECUTE FUNCTION app.set_follow_status();
--> statement-breakpoint

-- Annehmen ist die einzige Änderung an einem Follow.
REVOKE UPDATE ON "follow" FROM api;
--> statement-breakpoint
GRANT UPDATE (status) ON "follow" TO api;
--> statement-breakpoint
CREATE FUNCTION app.check_follow_update() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF NOT (OLD.status = 'pending' AND NEW.status = 'accepted') THEN
    RAISE EXCEPTION 'Nur offene Anfragen lassen sich annehmen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER follow_annehmen BEFORE UPDATE ON "follow"
  FOR EACH ROW EXECUTE FUNCTION app.check_follow_update();
--> statement-breakpoint

-- Blockieren beendet Follows in beide Richtungen.
CREATE FUNCTION app.remove_follows_on_block() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
BEGIN
  DELETE FROM public.follow
  WHERE (follower_id = NEW.blocker_id AND followee_id = NEW.blocked_id)
     OR (follower_id = NEW.blocked_id AND followee_id = NEW.blocker_id);
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER block_follows_entfernen AFTER INSERT ON "block"
  FOR EACH ROW EXECUTE FUNCTION app.remove_follows_on_block();
--> statement-breakpoint

-- Kommentare: Admins ändern nur den Moderationsstatus, Autoren nichts.
REVOKE UPDATE ON "workout_comment" FROM api;
--> statement-breakpoint
GRANT UPDATE (moderation_status) ON "workout_comment" TO api;
--> statement-breakpoint

-- Meldungen: Admins setzen nur Status und Bearbeitung, gelöscht wird nichts.
REVOKE UPDATE, DELETE ON "report" FROM api;
--> statement-breakpoint
GRANT UPDATE (status, handled_by, handled_at) ON "report" TO api;
--> statement-breakpoint

-- Likes werden gesetzt oder entfernt, nie geändert.
REVOKE UPDATE ON "workout_like" FROM api;
