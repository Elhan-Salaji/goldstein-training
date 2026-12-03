ALTER POLICY "kommentar_lesen" ON "workout_comment" TO api USING ((exists (select 1 from workout w where w.id = workout_id) and (moderation_status = 'visible' or author_id = app.current_user_id())
        and not app.is_blocked_between(author_id)) or app.has_role('admin')
        or exists (select 1 from workout w where w.id = workout_id and w.user_id = app.current_user_id()));