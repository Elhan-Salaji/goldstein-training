CREATE TYPE "public"."consent_purpose" AS ENUM('terms', 'privacy', 'health_data', 'trainer_sharing');--> statement-breakpoint
CREATE TYPE "public"."link_status" AS ENUM('requested', 'active', 'declined', 'ended');--> statement-breakpoint
CREATE TABLE "body_measurement" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"metric_key" text NOT NULL,
	"value" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "koerperwert_bekannt" CHECK (metric_key in ('body_weight_kg', 'body_fat_pct', 'waist_cm', 'chest_cm', 'hip_cm', 'arm_cm', 'thigh_cm')),
	CONSTRAINT "koerperwert_sinnvoll" CHECK (value > 0 and value < 1000)
);
--> statement-breakpoint
ALTER TABLE "body_measurement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "consent" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" "consent_purpose" NOT NULL,
	"version" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "widerruf_nach_erteilung" CHECK (revoked_at is null or revoked_at >= granted_at)
);
--> statement-breakpoint
ALTER TABLE "consent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trainer_client_link" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trainer_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"status" "link_status" DEFAULT 'requested' NOT NULL,
	"consent_id" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "nicht_sich_selbst" CHECK (trainer_id <> client_id)
);
--> statement-breakpoint
ALTER TABLE "trainer_client_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trainer_feedback" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workout_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_laenge" CHECK (char_length(body) between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "trainer_feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "body_measurement" ADD CONSTRAINT "body_measurement_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent" ADD CONSTRAINT "consent_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_client_link" ADD CONSTRAINT "trainer_client_link_trainer_id_user_id_fk" FOREIGN KEY ("trainer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_client_link" ADD CONSTRAINT "trainer_client_link_client_id_user_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_client_link" ADD CONSTRAINT "trainer_client_link_consent_id_consent_id_fk" FOREIGN KEY ("consent_id") REFERENCES "public"."consent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_feedback" ADD CONSTRAINT "trainer_feedback_trainer_id_user_id_fk" FOREIGN KEY ("trainer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_feedback" ADD CONSTRAINT "trainer_feedback_workout_id_client_id_workout_id_user_id_fk" FOREIGN KEY ("workout_id","client_id") REFERENCES "public"."workout"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "body_measurement_user_id_server_seq_index" ON "body_measurement" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "consent_user_id_purpose_index" ON "consent" USING btree ("user_id","purpose");--> statement-breakpoint
CREATE UNIQUE INDEX "verknuepfung_offen" ON "trainer_client_link" USING btree ("trainer_id","client_id") WHERE status in ('requested', 'active');--> statement-breakpoint
CREATE INDEX "trainer_client_link_client_id_index" ON "trainer_client_link" USING btree ("client_id");--> statement-breakpoint
CREATE POLICY "routine_trainer_lesen" ON "routine" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "routine_trainer_bearbeiten" ON "routine" AS PERMISSIVE FOR ALL TO "api" USING (app.is_active_trainer_of(user_id) and assigned_by_trainer_id = app.current_user_id()) WITH CHECK (app.is_active_trainer_of(user_id) and assigned_by_trainer_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "routine_uebung_trainer_lesen" ON "routine_exercise" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "routine_uebung_trainer_bearbeiten" ON "routine_exercise" AS PERMISSIVE FOR ALL TO "api" USING (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id())) WITH CHECK (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id()));--> statement-breakpoint
CREATE POLICY "routine_satz_trainer_lesen" ON "routine_set" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "routine_satz_trainer_bearbeiten" ON "routine_set" AS PERMISSIVE FOR ALL TO "api" USING (app.is_active_trainer_of(user_id) and exists (select 1 from routine_exercise re
  join routine r on r.id = re.routine_id
  where re.id = routine_exercise_id and r.assigned_by_trainer_id = app.current_user_id())) WITH CHECK (app.is_active_trainer_of(user_id) and exists (select 1 from routine_exercise re
  join routine r on r.id = re.routine_id
  where re.id = routine_exercise_id and r.assigned_by_trainer_id = app.current_user_id()));--> statement-breakpoint
CREATE POLICY "workout_trainer_lesen" ON "workout" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "workout_uebung_trainer_lesen" ON "workout_exercise" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "workout_satz_trainer_lesen" ON "workout_set" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "koerperdaten_lesen" ON "body_measurement" AS PERMISSIVE FOR SELECT TO "api" USING (user_id = app.current_user_id() or app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "koerperdaten_schreiben" ON "body_measurement" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (user_id = app.current_user_id() and app.has_consent('health_data'));--> statement-breakpoint
CREATE POLICY "koerperdaten_aendern" ON "body_measurement" AS PERMISSIVE FOR UPDATE TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and app.has_consent('health_data'));--> statement-breakpoint
CREATE POLICY "koerperdaten_loeschen" ON "body_measurement" AS PERMISSIVE FOR DELETE TO "api" USING (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "einwilligung_lesen" ON "consent" AS PERMISSIVE FOR SELECT TO "api" USING (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "einwilligung_erteilen" ON "consent" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (user_id = app.current_user_id() and revoked_at is null);--> statement-breakpoint
CREATE POLICY "einwilligung_widerrufen" ON "consent" AS PERMISSIVE FOR UPDATE TO "api" USING (user_id = app.current_user_id() and revoked_at is null) WITH CHECK (user_id = app.current_user_id() and revoked_at is not null);--> statement-breakpoint
CREATE POLICY "verknuepfung_lesen" ON "trainer_client_link" AS PERMISSIVE FOR SELECT TO "api" USING (client_id = app.current_user_id() or trainer_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "verknuepfung_anfragen" ON "trainer_client_link" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (client_id = app.current_user_id() and status = 'requested'
        and app.user_has_role(trainer_id, 'trainer')
        and app.owns_active_consent(consent_id, 'trainer_sharing'));--> statement-breakpoint
CREATE POLICY "verknuepfung_entscheiden" ON "trainer_client_link" AS PERMISSIVE FOR UPDATE TO "api" USING (client_id = app.current_user_id() or trainer_id = app.current_user_id()) WITH CHECK (client_id = app.current_user_id() or trainer_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "feedback_lesen" ON "trainer_feedback" AS PERMISSIVE FOR SELECT TO "api" USING (client_id = app.current_user_id() or trainer_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "feedback_schreiben" ON "trainer_feedback" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (trainer_id = app.current_user_id() and app.is_active_trainer_of(client_id));--> statement-breakpoint
CREATE POLICY "feedback_loeschen" ON "trainer_feedback" AS PERMISSIVE FOR DELETE TO "api" USING (trainer_id = app.current_user_id());