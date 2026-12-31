CREATE TABLE "banned_email" (
	"email_hmac" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "banned_email" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sperrabdruck_anmeldung" ON "banned_email" AS PERMISSIVE FOR ALL TO "auth" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "sperrabdruck_abgelaufen_lesen" ON "banned_email" AS PERMISSIVE FOR SELECT TO "api" USING (expires_at <= now());--> statement-breakpoint
CREATE POLICY "sperrabdruck_abgelaufen_loeschen" ON "banned_email" AS PERMISSIVE FOR DELETE TO "api" USING (expires_at <= now());--> statement-breakpoint
-- Von Hand, drizzle-kit erzeugt keine Rechte. Die API bekäme über die Vorgaben
-- alles, sie darf aber nur Abgelaufenes wegräumen (#295).
REVOKE INSERT, UPDATE ON "banned_email" FROM api;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "banned_email" TO auth;
