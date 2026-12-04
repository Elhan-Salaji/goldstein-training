CREATE POLICY "api_verbundene_lesen" ON "user" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from trainer_client_link l
        where l.status in ('requested', 'active')
          and ((l.trainer_id = app.current_user_id() and l.client_id = "user".id)
            or (l.client_id = app.current_user_id() and l.trainer_id = "user".id))));