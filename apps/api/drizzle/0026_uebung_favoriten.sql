CREATE TABLE "exercise_favorite" (
	"user_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_favorite_user_id_exercise_id_pk" PRIMARY KEY("user_id","exercise_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_favorite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exercise_favorite" ADD CONSTRAINT "exercise_favorite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_favorite" ADD CONSTRAINT "exercise_favorite_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_favorite_exercise_id_index" ON "exercise_favorite" USING btree ("exercise_id");--> statement-breakpoint
CREATE POLICY "favorit_eigene" ON "exercise_favorite" AS PERMISSIVE FOR ALL TO "api" USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id() and exists (select 1 from exercise e where e.id = exercise_id));