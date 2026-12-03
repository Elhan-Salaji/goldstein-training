CREATE TYPE "public"."media_visibility" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TABLE "exercise_media" (
	"exercise_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"is_main" boolean DEFAULT false NOT NULL,
	CONSTRAINT "exercise_media_exercise_id_media_id_pk" PRIMARY KEY("exercise_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_media" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"sha256" text NOT NULL,
	"visibility" "media_visibility" DEFAULT 'private' NOT NULL,
	"source" text NOT NULL,
	"source_ref" text,
	"license" text,
	"license_author" text,
	"license_url" text,
	"ai_generated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_source_sourceRef_unique" UNIQUE("source","source_ref"),
	CONSTRAINT "media_typ" CHECK (mime = 'image/webp'),
	CONSTRAINT "media_quelle" CHECK (source in ('wger', 'admin', 'user'))
);
--> statement-breakpoint
ALTER TABLE "media" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exercise_media" ADD CONSTRAINT "exercise_media_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_media" ADD CONSTRAINT "exercise_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_media_media_id_index" ON "exercise_media" USING btree ("media_id");--> statement-breakpoint
CREATE POLICY "uebung_medien_lesen" ON "exercise_media" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "uebung_medien_schreiben" ON "exercise_media" AS PERMISSIVE FOR ALL TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin'))))) WITH CHECK (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin')))));--> statement-breakpoint
CREATE POLICY "medien_lesen" ON "media" AS PERMISSIVE FOR SELECT TO "api" USING (visibility = 'public' or owner_id = app.current_user_id()
        or app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "medien_admin" ON "media" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));