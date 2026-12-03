CREATE TYPE "public"."exercise_source" AS ENUM('wger', 'admin', 'user');--> statement-breakpoint
CREATE TYPE "public"."exercise_status" AS ENUM('active', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."muscle_role" AS ENUM('primary', 'secondary');--> statement-breakpoint
CREATE TABLE "equipment" (
	"id" smallint PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name_de" text NOT NULL,
	CONSTRAINT "equipment_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "equipment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid,
	"source" "exercise_source" NOT NULL,
	"source_ref" text,
	"license" text,
	"license_author" text,
	"license_url" text,
	"status" "exercise_status" DEFAULT 'active' NOT NULL,
	"exercise_type" text DEFAULT 'weight_reps' NOT NULL,
	"category_id" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "exercise_source_sourceRef_unique" UNIQUE("source","source_ref"),
	CONSTRAINT "exercise_type_bekannt" CHECK (exercise_type in ('weight_reps', 'bodyweight_reps', 'assisted_bodyweight', 'weighted_bodyweight', 'duration', 'distance_duration', 'weight_distance')),
	CONSTRAINT "exercise_eigentuemer" CHECK ((source = 'user') = (owner_id is not null))
);
--> statement-breakpoint
ALTER TABLE "exercise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise_category" (
	"id" smallint PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name_de" text NOT NULL,
	CONSTRAINT "exercise_category_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "exercise_category" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise_equipment" (
	"exercise_id" uuid NOT NULL,
	"equipment_id" smallint NOT NULL,
	CONSTRAINT "exercise_equipment_exercise_id_equipment_id_pk" PRIMARY KEY("exercise_id","equipment_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_equipment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise_muscle" (
	"exercise_id" uuid NOT NULL,
	"muscle_id" smallint NOT NULL,
	"role" "muscle_role" NOT NULL,
	CONSTRAINT "exercise_muscle_exercise_id_muscle_id_pk" PRIMARY KEY("exercise_id","muscle_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_muscle" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise_translation" (
	"exercise_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"license" text,
	"license_author" text,
	CONSTRAINT "exercise_translation_exercise_id_locale_pk" PRIMARY KEY("exercise_id","locale"),
	CONSTRAINT "uebersetzung_sprache" CHECK (locale in ('de', 'en'))
);
--> statement-breakpoint
ALTER TABLE "exercise_translation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "muscle" (
	"id" smallint PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name_de" text NOT NULL,
	"name_latin" text NOT NULL,
	"is_front" boolean NOT NULL,
	CONSTRAINT "muscle_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "muscle" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_category_id_exercise_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."exercise_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_equipment" ADD CONSTRAINT "exercise_equipment_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_equipment" ADD CONSTRAINT "exercise_equipment_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_muscle" ADD CONSTRAINT "exercise_muscle_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_muscle" ADD CONSTRAINT "exercise_muscle_muscle_id_muscle_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_translation" ADD CONSTRAINT "exercise_translation_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_owner_id_index" ON "exercise" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "exercise_translation_name_idx" ON "exercise_translation" USING gin (to_tsvector('simple', "name"));--> statement-breakpoint
CREATE POLICY "geraet_lesen" ON "equipment" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "geraet_admin" ON "equipment" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "uebung_lesen" ON "exercise" AS PERMISSIVE FOR SELECT TO "api" USING ((owner_id is null and status = 'active' and app.current_user_id() is not null)
        or owner_id = app.current_user_id() or app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "uebung_anlegen" ON "exercise" AS PERMISSIVE FOR INSERT TO "api" WITH CHECK ((source = 'user' and owner_id = app.current_user_id())
        or (owner_id is null and app.has_role('admin')));--> statement-breakpoint
CREATE POLICY "uebung_aendern" ON "exercise" AS PERMISSIVE FOR UPDATE TO "api" USING (owner_id = app.current_user_id() or (owner_id is null and app.has_role('admin'))) WITH CHECK ((source = 'user' and owner_id = app.current_user_id())
        or (owner_id is null and app.has_role('admin')));--> statement-breakpoint
CREATE POLICY "uebung_loeschen" ON "exercise" AS PERMISSIVE FOR DELETE TO "api" USING (owner_id = app.current_user_id() or (owner_id is null and app.has_role('admin')));--> statement-breakpoint
CREATE POLICY "kategorie_lesen" ON "exercise_category" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "kategorie_admin" ON "exercise_category" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));--> statement-breakpoint
CREATE POLICY "uebung_geraet_lesen" ON "exercise_equipment" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "uebung_geraet_schreiben" ON "exercise_equipment" AS PERMISSIVE FOR ALL TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin'))))) WITH CHECK (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin')))));--> statement-breakpoint
CREATE POLICY "uebung_muskel_lesen" ON "exercise_muscle" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "uebung_muskel_schreiben" ON "exercise_muscle" AS PERMISSIVE FOR ALL TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin'))))) WITH CHECK (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin')))));--> statement-breakpoint
CREATE POLICY "uebersetzung_lesen" ON "exercise_translation" AS PERMISSIVE FOR SELECT TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id));--> statement-breakpoint
CREATE POLICY "uebersetzung_schreiben" ON "exercise_translation" AS PERMISSIVE FOR ALL TO "api" USING (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin'))))) WITH CHECK (exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = app.current_user_id() or (e.owner_id is null and app.has_role('admin')))));--> statement-breakpoint
CREATE POLICY "muskel_lesen" ON "muscle" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "muskel_admin" ON "muscle" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));