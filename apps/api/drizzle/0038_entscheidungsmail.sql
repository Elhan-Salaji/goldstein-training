-- Versandstand der Mails zu einer Entscheidung (#316, Art. 16 und 17 DSA).
-- Nur Admins (RLS). Die API ändert allein den Stand, nie Betreff oder Text, und
-- löscht nicht: Die Zeilen gehen mit der Meldung. Vorläufige Nummer, wird 0042.
CREATE TYPE "public"."mail_recipient" AS ENUM('affected', 'reporter');--> statement-breakpoint
CREATE TABLE "decision_mail" (
	"report_id" uuid NOT NULL,
	"recipient" "mail_recipient" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "decision_mail_report_id_recipient_pk" PRIMARY KEY("report_id","recipient")
);
--> statement-breakpoint
ALTER TABLE "decision_mail" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "decision_mail" ADD CONSTRAINT "decision_mail_report_id_report_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "entscheidungsmail_admin" ON "decision_mail" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
REVOKE UPDATE, DELETE ON "decision_mail" FROM api;--> statement-breakpoint
GRANT UPDATE (claimed_at, sent_at) ON "decision_mail" TO api;
