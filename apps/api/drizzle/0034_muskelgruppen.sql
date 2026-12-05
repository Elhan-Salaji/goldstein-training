-- Muskelgruppen (#142): Die Übungsliste lässt sich nach Gruppen filtern, die
-- Statistik fasst Muskeln zu Gruppen zusammen. Dazu Muskeln, die wger nicht
-- kennt. Sie bekommen IDs ab 101, damit sie nie mit wger-IDs zusammenstoßen.
CREATE TABLE "muscle_group" (
	"id" smallint PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name_de" text NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "muscle_group_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "muscle_group" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "muscle_group" ("id", "key", "name_de", "position") VALUES
  (1, 'chest', 'Brust', 1),
  (2, 'back', 'Rücken', 2),
  (3, 'shoulders', 'Schultern', 3),
  (4, 'arms', 'Arme', 4),
  (5, 'core', 'Bauch', 5),
  (6, 'legs', 'Beine', 6),
  (7, 'glutes', 'Gesäß', 7);--> statement-breakpoint
-- Erst ohne NOT NULL: Die Muskeln aus dem wger-Import brauchen noch eine Gruppe.
ALTER TABLE "muscle" ADD COLUMN "group_id" smallint;--> statement-breakpoint
UPDATE "muscle" SET "group_id" = CASE "key"
  WHEN 'chest' THEN 1
  WHEN 'serratus' THEN 1
  WHEN 'lats' THEN 2
  WHEN 'traps' THEN 2
  WHEN 'front_delts' THEN 3
  WHEN 'biceps' THEN 4
  WHEN 'brachialis' THEN 4
  WHEN 'triceps' THEN 4
  WHEN 'abs' THEN 5
  WHEN 'obliques' THEN 5
  WHEN 'quads' THEN 6
  WHEN 'hamstrings' THEN 6
  WHEN 'calves' THEN 6
  WHEN 'soleus' THEN 6
  WHEN 'glutes' THEN 7
END;--> statement-breakpoint
INSERT INTO "muscle" ("id", "key", "name_de", "name_latin", "is_front", "group_id") VALUES
  (101, 'forearms', 'Unterarme', 'Musculi antebrachii', true, 4),
  (102, 'lower_back', 'Unterer Rücken', 'Erector spinae', false, 2),
  (103, 'upper_back', 'Oberer Rücken', 'Rhomboidei', false, 2),
  (104, 'side_delts', 'Seitliche Schulter', 'Deltoideus pars acromialis', true, 3),
  (105, 'rear_delts', 'Hintere Schulter', 'Deltoideus pars spinalis', false, 3),
  (106, 'adductors', 'Adduktoren', 'Adductores', true, 6),
  (107, 'abductors', 'Abduktoren', 'Gluteus medius', false, 7)
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "muscle" ALTER COLUMN "group_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "muscle" ADD CONSTRAINT "muscle_group_id_muscle_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."muscle_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "muskelgruppe_lesen" ON "muscle_group" AS PERMISSIVE FOR SELECT TO "api" USING (app.current_user_id() is not null);--> statement-breakpoint
CREATE POLICY "muskelgruppe_admin" ON "muscle_group" AS PERMISSIVE FOR ALL TO "api" USING (app.has_role('admin')) WITH CHECK (app.has_role('admin'));
