-- Admins sehen Name und E-Mail der Personen, die an einer Meldung beteiligt sind,
-- für die Mails nach der Entscheidung (#115, Digital Services Act Art. 16 und 17).
CREATE POLICY "api_admin_meldungen" ON "user" AS PERMISSIVE FOR SELECT TO "api" USING (app.has_role('admin') and exists (select 1 from report r
        where r.reporter_id = "user".id or r.target_user_id = "user".id));