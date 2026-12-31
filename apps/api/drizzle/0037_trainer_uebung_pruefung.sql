-- Nachtrag zu 0036 (Prüfung von #285): Auch die Trainer-Policy verlangt beim
-- Schreiben eine verwendbare Übung, nicht nur checkRoutine in der API.
ALTER POLICY "routine_uebung_trainer_bearbeiten" ON "routine_exercise" TO api USING (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id())) WITH CHECK (app.is_active_trainer_of(user_id) and exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = app.current_user_id()) and (deleted_at is not null or exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id]))));