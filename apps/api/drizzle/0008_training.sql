CREATE TYPE "public"."set_type" AS ENUM('warmup', 'normal', 'drop', 'failure');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('public', 'followers', 'private');--> statement-breakpoint
CREATE TABLE "exercise_type_metric" (
	"exercise_type" text NOT NULL,
	"metric_key" text NOT NULL,
	"required" boolean NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "exercise_type_metric_exercise_type_metric_key_pk" PRIMARY KEY("exercise_type","metric_key")
);
--> statement-breakpoint
ALTER TABLE "exercise_type_metric" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "metric_definition" (
	"key" text PRIMARY KEY NOT NULL,
	"unit_dimension" text NOT NULL,
	"value_type" text NOT NULL,
	"min_value" numeric NOT NULL,
	"max_value" numeric NOT NULL,
	CONSTRAINT "messgroesse_typ" CHECK (value_type in ('integer', 'decimal'))
);
--> statement-breakpoint
ALTER TABLE "metric_definition" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "routine" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"folder_id" uuid,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"assigned_by_trainer_id" uuid,
	"source_routine_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "routine_id_userId_unique" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "routine" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "routine_exercise" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"superset_group" smallint,
	"rest_seconds" integer,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "routine_exercise_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "pause_sinnvoll" CHECK (rest_seconds is null or rest_seconds between 0 and 3600)
);
--> statement-breakpoint
ALTER TABLE "routine_exercise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "routine_folder" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "routine_folder_id_userId_unique" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "routine_folder" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "routine_set" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"set_type" "set_type" DEFAULT 'normal' NOT NULL,
	"target_metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "zielwerte_objekt" CHECK (jsonb_typeof(target_metrics) = 'object')
);
--> statement-breakpoint
ALTER TABLE "routine_set" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workout" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid,
	"name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "workout_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "workout_zeitraum" CHECK (ended_at is null or ended_at >= started_at)
);
--> statement-breakpoint
ALTER TABLE "workout" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workout_exercise" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"workout_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"superset_group" smallint,
	"rest_seconds" integer,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "workout_exercise_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "workout_pause_sinnvoll" CHECK (rest_seconds is null or rest_seconds between 0 and 3600)
);
--> statement-breakpoint
ALTER TABLE "workout_exercise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workout_set" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"workout_exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"set_type" "set_type" DEFAULT 'normal' NOT NULL,
	"metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"completed_at" timestamp with time zone,
	"weight_kg" numeric GENERATED ALWAYS AS (((metrics ->> 'weight_kg')::numeric)) STORED,
	"reps" integer GENERATED ALWAYS AS (((metrics ->> 'reps')::integer)) STORED,
	"duration_s" integer GENERATED ALWAYS AS (((metrics ->> 'duration_s')::integer)) STORED,
	"distance_m" numeric GENERATED ALWAYS AS (((metrics ->> 'distance_m')::numeric)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"server_seq" bigint DEFAULT nextval('app.sync_seq') NOT NULL,
	CONSTRAINT "satzwerte_objekt" CHECK (jsonb_typeof(metrics) = 'object'),
	CONSTRAINT "gewicht_sinnvoll" CHECK (weight_kg is null or weight_kg between 0 and 1000),
	CONSTRAINT "wiederholungen_sinnvoll" CHECK (reps is null or reps between 0 and 1000),
	CONSTRAINT "dauer_sinnvoll" CHECK (duration_s is null or duration_s between 0 and 86400),
	CONSTRAINT "strecke_sinnvoll" CHECK (distance_m is null or distance_m between 0 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "workout_set" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exercise_type_metric" ADD CONSTRAINT "exercise_type_metric_metric_key_metric_definition_key_fk" FOREIGN KEY ("metric_key") REFERENCES "public"."metric_definition"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_assigned_by_trainer_id_user_id_fk" FOREIGN KEY ("assigned_by_trainer_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_folder_id_user_id_routine_folder_id_user_id_fk" FOREIGN KEY ("folder_id","user_id") REFERENCES "public"."routine_folder"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_source_routine_id_routine_id_fk" FOREIGN KEY ("source_routine_id") REFERENCES "public"."routine"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_exercise" ADD CONSTRAINT "routine_exercise_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_exercise" ADD CONSTRAINT "routine_exercise_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_exercise" ADD CONSTRAINT "routine_exercise_routine_id_user_id_routine_id_user_id_fk" FOREIGN KEY ("routine_id","user_id") REFERENCES "public"."routine"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_folder" ADD CONSTRAINT "routine_folder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_set" ADD CONSTRAINT "routine_set_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_set" ADD CONSTRAINT "routine_set_routine_exercise_id_user_id_routine_exercise_id_user_id_fk" FOREIGN KEY ("routine_exercise_id","user_id") REFERENCES "public"."routine_exercise"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout" ADD CONSTRAINT "workout_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout" ADD CONSTRAINT "workout_routine_id_user_id_routine_id_user_id_fk" FOREIGN KEY ("routine_id","user_id") REFERENCES "public"."routine"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercise" ADD CONSTRAINT "workout_exercise_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercise" ADD CONSTRAINT "workout_exercise_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercise" ADD CONSTRAINT "workout_exercise_workout_id_user_id_workout_id_user_id_fk" FOREIGN KEY ("workout_id","user_id") REFERENCES "public"."workout"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set" ADD CONSTRAINT "workout_set_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set" ADD CONSTRAINT "workout_set_workout_exercise_id_user_id_workout_exercise_id_user_id_fk" FOREIGN KEY ("workout_exercise_id","user_id") REFERENCES "public"."workout_exercise"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_user_id_server_seq_index" ON "routine" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "routine_exercise_user_id_server_seq_index" ON "routine_exercise" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "routine_folder_user_id_server_seq_index" ON "routine_folder" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "routine_set_user_id_server_seq_index" ON "routine_set" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "workout_user_id_server_seq_index" ON "workout" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "workout_user_id_started_at_index" ON "workout" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "workout_exercise_user_id_server_seq_index" ON "workout_exercise" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE INDEX "workout_exercise_user_id_exercise_id_index" ON "workout_exercise" USING btree ("user_id","exercise_id");--> statement-breakpoint
CREATE INDEX "workout_set_user_id_server_seq_index" ON "workout_set" USING btree ("user_id","server_seq");--> statement-breakpoint
CREATE POLICY "typ_messgroesse_lesen" ON "exercise_type_metric" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "messgroesse_lesen" ON "metric_definition" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "routine_eigentuemer" ON "routine" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "routine_uebung_eigentuemer" ON "routine_exercise" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "ordner_eigentuemer" ON "routine_folder" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "routine_satz_eigentuemer" ON "routine_set" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "workout_eigentuemer" ON "workout" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY "workout_uebung_eigentuemer" ON "workout_exercise" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "workout_satz_eigentuemer" ON "workout_set" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());