CREATE TYPE "public"."follow_status" AS ENUM('pending', 'accepted');--> statement-breakpoint
CREATE TYPE "public"."moderation_status" AS ENUM('visible', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."record_type" AS ENUM('heaviest_weight', 'best_e1rm', 'most_reps', 'best_set_volume', 'best_workout_volume');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('open', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."report_target" AS ENUM('workout', 'comment', 'user');--> statement-breakpoint
CREATE TYPE "public"."unit_system" AS ENUM('metric', 'imperial');--> statement-breakpoint
CREATE TABLE "block" (
	"blocker_id" uuid NOT NULL,
	"blocked_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_blocker_id_blocked_id_pk" PRIMARY KEY("blocker_id","blocked_id"),
	CONSTRAINT "nicht_sich_selbst_blockieren" CHECK (blocker_id <> blocked_id)
);
--> statement-breakpoint
ALTER TABLE "block" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "follow" (
	"follower_id" uuid NOT NULL,
	"followee_id" uuid NOT NULL,
	"status" "follow_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_follower_id_followee_id_pk" PRIMARY KEY("follower_id","followee_id"),
	CONSTRAINT "nicht_sich_selbst_folgen" CHECK (follower_id <> followee_id)
);
--> statement-breakpoint
ALTER TABLE "follow" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "milestone_definition" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon_media_id" uuid,
	"rule" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "milestone_definition_key_unique" UNIQUE("key"),
	CONSTRAINT "regel_objekt" CHECK (jsonb_typeof(rule) = 'object' and rule ? 'metric')
);
--> statement-breakpoint
ALTER TABLE "milestone_definition" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "personal_record" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"type" "record_type" NOT NULL,
	"value" numeric NOT NULL,
	"workout_set_id" uuid,
	"workout_id" uuid,
	"achieved_at" timestamp with time zone NOT NULL,
	"superseded_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL
);
--> statement-breakpoint
ALTER TABLE "personal_record" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"avatar_media_id" uuid,
	"privacy" "visibility" DEFAULT 'private' NOT NULL,
	"unit_system" "unit_system" DEFAULT 'metric' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profil_name_format" CHECK (username ~ '^[a-zA-Z0-9_.]{3,30}$'),
	CONSTRAINT "profil_bio_laenge" CHECK (char_length(bio) <= 500)
);
--> statement-breakpoint
ALTER TABLE "profile" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "report" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"target_type" "report_target" NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "report_status" DEFAULT 'open' NOT NULL,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meldung_laenge" CHECK (char_length(reason) between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "report" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_milestone" (
	"user_id" uuid NOT NULL,
	"milestone_id" uuid NOT NULL,
	"achieved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workout_id" uuid,
	CONSTRAINT "user_milestone_user_id_milestone_id_pk" PRIMARY KEY("user_id","milestone_id")
);
--> statement-breakpoint
ALTER TABLE "user_milestone" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workout_comment" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workout_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"moderation_status" "moderation_status" DEFAULT 'visible' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kommentar_laenge" CHECK (char_length(body) between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "workout_comment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workout_like" (
	"workout_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workout_like_workout_id_user_id_pk" PRIMARY KEY("workout_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "workout_like" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "block" ADD CONSTRAINT "block_blocker_id_user_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block" ADD CONSTRAINT "block_blocked_id_user_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow" ADD CONSTRAINT "follow_follower_id_user_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow" ADD CONSTRAINT "follow_followee_id_user_id_fk" FOREIGN KEY ("followee_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_workout_set_id_workout_set_id_fk" FOREIGN KEY ("workout_set_id") REFERENCES "public"."workout_set"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_workout_id_workout_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workout"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_reporter_id_user_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_handled_by_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_milestone" ADD CONSTRAINT "user_milestone_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_milestone" ADD CONSTRAINT "user_milestone_milestone_id_milestone_definition_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestone_definition"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_milestone" ADD CONSTRAINT "user_milestone_workout_id_workout_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workout"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_comment" ADD CONSTRAINT "workout_comment_workout_id_workout_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workout"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_comment" ADD CONSTRAINT "workout_comment_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_like" ADD CONSTRAINT "workout_like_workout_id_workout_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workout"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_like" ADD CONSTRAINT "workout_like_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follow_followee_id_index" ON "follow" USING btree ("followee_id");--> statement-breakpoint
CREATE INDEX "personal_record_user_id_exercise_id_type_index" ON "personal_record" USING btree ("user_id","exercise_id","type");--> statement-breakpoint
CREATE INDEX "personal_record_user_id_server_seq_index" ON "personal_record" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE UNIQUE INDEX "profil_name_eindeutig" ON "profile" USING btree (lower("username"));--> statement-breakpoint
CREATE INDEX "report_status_index" ON "report" USING btree ("status");--> statement-breakpoint
CREATE INDEX "workout_comment_workout_id_index" ON "workout_comment" USING btree ("workout_id");--> statement-breakpoint
CREATE POLICY "workout_community_lesen" ON "workout" AS PERMISSIVE FOR SELECT TO "api" USING (user_id <> app.current_user_id() and app.can_see_workout(user_id, visibility::text));--> statement-breakpoint
CREATE POLICY "workout_uebung_community_lesen" ON "workout_exercise" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from workout w where w.id = workout_id));--> statement-breakpoint
CREATE POLICY "workout_satz_community_lesen" ON "workout_set" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from workout_exercise we where we.id = workout_exercise_id));--> statement-breakpoint
CREATE POLICY "blockieren_eigene" ON "block" AS PERMISSIVE FOR ALL TO "api" USING (blocker_id = app.current_user_id()) WITH CHECK (blocker_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "folgen_lesen" ON "follow" AS PERMISSIVE FOR SELECT TO "api" USING (follower_id = app.current_user_id() or followee_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "folgen_anfragen" ON "follow" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (follower_id = app.current_user_id() and not app.is_blocked_between(followee_id));--> statement-breakpoint
CREATE POLICY "folgen_annehmen" ON "follow" AS PERMISSIVE FOR UPDATE TO "api" USING (followee_id = app.current_user_id()) WITH CHECK (followee_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "folgen_beenden" ON "follow" AS PERMISSIVE FOR DELETE TO "api" USING (follower_id = app.current_user_id() or followee_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "meilenstein_lesen" ON "milestone_definition" AS PERMISSIVE FOR SELECT TO "api" USING ((active and app.current_user_id() is not null) or app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "meilenstein_admin" ON "milestone_definition" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "rekord_eigene" ON "personal_record" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "rekord_trainer" ON "personal_record" AS PERMISSIVE FOR SELECT TO "api" USING (app.is_active_trainer_of(user_id));--> statement-breakpoint
CREATE POLICY "profil_lesen" ON "profile" AS PERMISSIVE FOR SELECT TO "api" USING (user_id = app.current_user_id() or (app.current_user_id() is not null and not app.is_blocked_between(user_id)));--> statement-breakpoint
CREATE POLICY "profil_eigenes" ON "profile" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "meldung_lesen" ON "report" AS PERMISSIVE FOR SELECT TO "api" USING (reporter_id = app.current_user_id() or app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "meldung_erstellen" ON "report" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (reporter_id = app.current_user_id() and status = 'open');--> statement-breakpoint
CREATE POLICY "meldung_bearbeiten" ON "report" AS PERMISSIVE FOR UPDATE TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "meilenstein_eigene" ON "user_milestone" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "kommentar_lesen" ON "workout_comment" AS PERMISSIVE FOR SELECT TO "api" USING ((exists (select 1 from workout w where w.id = workout_id) and (moderation_status = 'visible' or author_id = app.current_user_id())
        and not app.is_blocked_between(author_id)) or app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "kommentar_schreiben" ON "workout_comment" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (author_id = app.current_user_id() and moderation_status = 'visible' and exists (select 1 from workout w where w.id = workout_id));--> statement-breakpoint
CREATE POLICY "kommentar_moderieren" ON "workout_comment" AS PERMISSIVE FOR UPDATE TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "kommentar_loeschen" ON "workout_comment" AS PERMISSIVE FOR DELETE TO "api" USING (author_id = app.current_user_id() or app.has_role('admin')
        or exists (select 1 from workout w where w.id = workout_id and w.user_id = app.current_user_id()));--> statement-breakpoint
CREATE POLICY "like_lesen" ON "workout_like" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from workout w where w.id = workout_id));--> statement-breakpoint
CREATE POLICY "like_setzen" ON "workout_like" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK (user_id = app.current_user_id() and exists (select 1 from workout w where w.id = workout_id));--> statement-breakpoint
CREATE POLICY "like_entfernen" ON "workout_like" AS PERMISSIVE FOR DELETE TO "api" USING (user_id = app.current_user_id());