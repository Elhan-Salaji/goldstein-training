/**
 * Meilensteine nach einem Workout prüfen (ADR 0012). Erreichte Meilensteine
 * bleiben erreicht, auch wenn das Workout später gelöscht wird.
 */
import { evaluate, parseRule, type UserStats, weeklyStreak } from '@gt/domain';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { milestoneDefinition, userMilestone } from '../db/schema/index.ts';

export const TIME_ZONE = 'Europe/Berlin';

/** Heutiges Datum in Berlin als 'JJJJ-MM-TT'. */
export function todayInBerlin(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(now);
}

export interface AchievedMilestone {
  id: string;
  key: string;
  name: string;
  description: string;
}

/** Bedingung für zählende Sätze abgeschlossener Workouts (Aliase w, we, s). */
// we.user_id und s.user_id ändern nichts am Ergebnis (Fremdschlüssel), sparen
// aber das Lesen aller Konten samt Policy-Prüfung pro Zeile.
const COUNTING = sql`w.user_id = app.current_user_id() and w.ended_at is not null and w.deleted_at is null
  and we.user_id = app.current_user_id() and s.user_id = app.current_user_id()
  and we.deleted_at is null and s.deleted_at is null
  and s.completed_at is not null and s.set_type <> 'warmup'`;

export async function loadStats(
  tx: Transaction,
  exerciseIds: readonly string[],
): Promise<UserStats> {
  const days = await tx.execute<{ day: string }>(sql`
    select distinct to_char(started_at at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as day
    from workout
    where user_id = app.current_user_id() and ended_at is not null and deleted_at is null`);
  const [count] = (
    await tx.execute<{ n: string }>(sql`
      select count(*) as n from workout
      where user_id = app.current_user_id() and ended_at is not null and deleted_at is null`)
  ).rows;
  const [volume] = (
    await tx.execute<{ kg: string | null }>(sql`
      select sum(s.weight_kg * s.reps) as kg
      from workout_set s
      join workout_exercise we on we.id = s.workout_exercise_id
      join workout w on w.id = we.workout_id
      where ${COUNTING} and s.weight_kg > 0 and s.reps > 0`)
  ).rows;

  const maxRepsByExercise: Record<string, number> = {};
  const maxWeightByExercise: Record<string, number> = {};
  if (exerciseIds.length > 0) {
    const maxima = await tx.execute<{
      exercise_id: string;
      reps: number | null;
      kg: string | null;
    }>(
      sql`
        select we.exercise_id, max(s.reps) as reps, max(s.weight_kg) as kg
        from workout_set s
        join workout_exercise we on we.id = s.workout_exercise_id
        join workout w on w.id = we.workout_id
        where ${COUNTING} and we.exercise_id in (${sql.join(
          exerciseIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        group by we.exercise_id`,
    );
    for (const row of maxima.rows) {
      if (row.reps !== null) maxRepsByExercise[row.exercise_id] = Number(row.reps);
      if (row.kg !== null) maxWeightByExercise[row.exercise_id] = Number(row.kg);
    }
  }

  return {
    workoutCount: Number(count?.n ?? 0),
    streakWeeks: weeklyStreak(
      days.rows.map((row) => row.day),
      todayInBerlin(),
    ),
    totalVolumeKg: Math.round(Number(volume?.kg ?? 0) * 10) / 10,
    maxRepsByExercise,
    maxWeightByExercise,
  };
}

/** Prüft alle noch nicht erreichten aktiven Meilensteine und trägt erreichte ein. */
export async function checkMilestones(
  tx: Transaction,
  userId: string,
  workoutId: string,
): Promise<AchievedMilestone[]> {
  const reached = tx
    .select({ id: userMilestone.milestoneId })
    .from(userMilestone)
    .where(eq(userMilestone.userId, userId));
  const open = await tx
    .select()
    .from(milestoneDefinition)
    .where(and(eq(milestoneDefinition.active, true), notInArray(milestoneDefinition.id, reached)));
  const rules = open.flatMap((definition) => {
    const rule = parseRule(definition.rule);
    return rule === null ? [] : [{ definition, rule }];
  });
  if (rules.length === 0) return [];

  const exerciseIds = [
    ...new Set(rules.flatMap(({ rule }) => ('exerciseId' in rule ? [rule.exerciseId] : []))),
  ].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const stats = await loadStats(tx, exerciseIds);

  const achieved = rules.filter(({ rule }) => evaluate(rule, stats).achieved);
  if (achieved.length === 0) return [];
  await tx
    .insert(userMilestone)
    .values(achieved.map(({ definition }) => ({ userId, milestoneId: definition.id, workoutId })))
    .onConflictDoNothing();
  return achieved.map(({ definition }) => ({
    id: definition.id,
    key: definition.key,
    name: definition.name,
    description: definition.description,
  }));
}
