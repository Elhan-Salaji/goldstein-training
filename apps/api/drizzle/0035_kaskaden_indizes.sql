CREATE INDEX "personal_record_workout_set_id_index" ON "personal_record" USING btree ("workout_set_id");--> statement-breakpoint
CREATE INDEX "personal_record_workout_id_index" ON "personal_record" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "personal_record_exercise_id_index" ON "personal_record" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "user_milestone_workout_id_index" ON "user_milestone" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "trainer_feedback_workout_id_index" ON "trainer_feedback" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "routine_source_routine_id_index" ON "routine" USING btree ("source_routine_id");--> statement-breakpoint
CREATE INDEX "routine_exercise_routine_id_index" ON "routine_exercise" USING btree ("routine_id");--> statement-breakpoint
CREATE INDEX "routine_exercise_exercise_id_index" ON "routine_exercise" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "routine_set_routine_exercise_id_index" ON "routine_set" USING btree ("routine_exercise_id");--> statement-breakpoint
CREATE INDEX "workout_routine_id_index" ON "workout" USING btree ("routine_id");--> statement-breakpoint
CREATE INDEX "workout_exercise_workout_id_index" ON "workout_exercise" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "workout_exercise_exercise_id_index" ON "workout_exercise" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "workout_set_workout_exercise_id_index" ON "workout_set" USING btree ("workout_exercise_id");