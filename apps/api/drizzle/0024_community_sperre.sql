CREATE TABLE "user_ban" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"banned_by" uuid,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sperre_grund_laenge" CHECK (char_length(reason) between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "user_ban" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "target_user_id" uuid;--> statement-breakpoint
ALTER TABLE "user_ban" ADD CONSTRAINT "user_ban_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_ban" ADD CONSTRAINT "user_ban_banned_by_user_id_fk" FOREIGN KEY ("banned_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "rekord_community" ON "personal_record" AS PERMISSIVE FOR SELECT TO "api" USING (workout_id is not null and exists (select 1 from workout w where w.id = workout_id));--> statement-breakpoint
CREATE POLICY "sperre_admin" ON "user_ban" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));