/**
 * Workouts des angemeldeten Nutzers (#57). Wie bei Routinen filtern alle
 * Abfragen zusätzlich auf user_id = Nutzer, gelöscht wird nur markiert.
 *
 * Ablauf: starten (leer oder aus Routine) → beim Loggen wiederholt als Ganzes
 * speichern → abschließen. Erst abgeschlossene Workouts zählen für Verlauf,
 * Rekorde und Meilensteine.
 */
import type {
  Calendar,
  PreviousSets,
  WorkoutDetail,
  WorkoutInput,
  WorkoutStart,
  WorkoutSummary,
} from '@gt/contracts';
import { checkMetrics } from '@gt/domain';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { workout, workoutExercise, workoutSet } from '../db/schema/index.ts';
import { exerciseLabels } from '../exercises/repository.ts';
import type { FieldError } from '../routes/validation.ts';
import { loadMetricRules } from './metric-rules.ts';
import { checkMilestones, TIME_ZONE, type AchievedMilestone } from './milestones.ts';
import { recomputeRecords, recordsOfWorkout, type StoredRecord } from './records.ts';
import { getRoutine } from './routines.ts';
import { lockSync } from './sync-lock.ts';

const now = sql`now()`;
/** Etwas Spielraum für abweichende Uhren der Geräte. */
const CLOCK_SKEW_MS = 5 * 60_000;

const ownWorkout = (userId: string, id: string) =>
  and(eq(workout.id, id), eq(workout.userId, userId), isNull(workout.deletedAt));

type SetRow = typeof workoutSet.$inferSelect;
type Metrics = Record<string, number>;

// --- Lesen --------------------------------------------------------------------

/** Sätze der Übungen aus dem jeweils letzten abgeschlossenen Workout vor `before`. */
async function previousSets(
  tx: Transaction,
  userId: string,
  exerciseIds: readonly string[],
  before: Date,
  exceptWorkoutId: string,
): Promise<Map<string, { setType: SetRow['setType']; metrics: Metrics }[]>> {
  const result = new Map<string, { setType: SetRow['setType']; metrics: Metrics }[]>();
  const ids = [...new Set(exerciseIds)];
  if (ids.length === 0) return result;
  const latest = await tx
    .selectDistinctOn([workoutExercise.exerciseId], {
      exerciseId: workoutExercise.exerciseId,
      workoutExerciseId: workoutExercise.id,
    })
    .from(workoutExercise)
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .where(
      and(
        eq(workout.userId, userId),
        inArray(workoutExercise.exerciseId, ids),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        isNull(workoutExercise.deletedAt),
        ne(workout.id, exceptWorkoutId),
        lt(workout.startedAt, before),
      ),
    )
    .orderBy(workoutExercise.exerciseId, desc(workout.startedAt), asc(workoutExercise.position));
  if (latest.length === 0) return result;
  const sets = await tx
    .select()
    .from(workoutSet)
    .where(
      and(
        inArray(
          workoutSet.workoutExerciseId,
          latest.map((row) => row.workoutExerciseId),
        ),
        isNull(workoutSet.deletedAt),
      ),
    )
    .orderBy(asc(workoutSet.position));
  for (const row of latest) {
    result.set(
      row.exerciseId,
      sets
        .filter((set) => set.workoutExerciseId === row.workoutExerciseId)
        .map((set) => ({ setType: set.setType, metrics: set.metrics as Metrics })),
    );
  }
  return result;
}

/** Sätze einer Übung aus dem letzten abgeschlossenen Workout vor diesem, null ohne eigenes Workout. */
export async function getPreviousSets(
  tx: Transaction,
  userId: string,
  workoutId: string,
  exerciseId: string,
): Promise<PreviousSets | null> {
  const [row] = await tx
    .select({ startedAt: workout.startedAt })
    .from(workout)
    .where(ownWorkout(userId, workoutId));
  if (row === undefined) return null;
  const previous = await previousSets(tx, userId, [exerciseId], row.startedAt, workoutId);
  return { exerciseId, sets: previous.get(exerciseId) ?? [] };
}

export async function getWorkout(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<WorkoutDetail | null> {
  const [row] = await tx.select().from(workout).where(ownWorkout(userId, id));
  if (row === undefined) return null;
  const exercises = await tx
    .select()
    .from(workoutExercise)
    .where(and(eq(workoutExercise.workoutId, id), isNull(workoutExercise.deletedAt)))
    .orderBy(asc(workoutExercise.position));
  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select()
          .from(workoutSet)
          .where(
            and(
              inArray(
                workoutSet.workoutExerciseId,
                exercises.map((entry) => entry.id),
              ),
              isNull(workoutSet.deletedAt),
            ),
          )
          .orderBy(asc(workoutSet.position));
  const exerciseIds = exercises.map((entry) => entry.exerciseId);
  const labels = await exerciseLabels(tx, exerciseIds);
  const previous = await previousSets(tx, userId, exerciseIds, row.startedAt, id);
  const records = await recordsOfWorkout(tx, userId, id);
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    routineId: row.routineId,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    exercises: exercises.map((entry) => {
      const label = labels.get(entry.exerciseId);
      return {
        id: entry.id,
        exerciseId: entry.exerciseId,
        name: label?.name ?? '',
        exerciseType: label?.exerciseType ?? 'weight_reps',
        thumbnail: label?.thumbnail ?? null,
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
        sets: sets
          .filter((set) => set.workoutExerciseId === entry.id)
          .map((set) => ({
            id: set.id,
            setType: set.setType,
            metrics: set.metrics as Metrics,
            completed: set.completedAt !== null,
          })),
        previousSets: previous.get(entry.exerciseId) ?? [],
      };
    }),
    records: records.map(({ exerciseId, type, value, setId }) => ({
      exerciseId,
      type,
      value,
      setId,
    })),
  };
}

/** Das laufende (nicht abgeschlossene) Workout, höchstens eins. */
export async function activeWorkoutId(tx: Transaction, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: workout.id })
    .from(workout)
    .where(and(eq(workout.userId, userId), isNull(workout.endedAt), isNull(workout.deletedAt)))
    .orderBy(desc(workout.startedAt))
    .limit(1);
  return row?.id ?? null;
}

/** Abgeschlossene Workouts, neueste zuerst. */
export async function listWorkouts(
  tx: Transaction,
  userId: string,
  query: { before?: string | undefined; limit: number },
): Promise<WorkoutSummary[]> {
  const rows = await tx
    .select()
    .from(workout)
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        query.before === undefined ? undefined : lt(workout.startedAt, new Date(query.before)),
      ),
    )
    .orderBy(desc(workout.startedAt))
    .limit(query.limit);
  return summarizeWorkouts(tx, rows);
}

type WorkoutRow = typeof workout.$inferSelect;

/**
 * Kennzahlen für die Liste: Übungen, Sätze, Volumen, Rekorde. Auch für den
 * Feed mit Workouts anderer, die RLS begrenzt, was sichtbar ist.
 */
export async function summarizeWorkouts(
  tx: Transaction,
  rows: readonly WorkoutRow[],
): Promise<WorkoutSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const idList = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );

  const totals = await tx.execute<{
    workout_id: string;
    sets: string;
    kg: string | null;
  }>(sql`
    select we.workout_id,
           count(*) filter (where s.completed_at is not null and s.set_type <> 'warmup') as sets,
           sum(s.weight_kg * s.reps) filter (
             where s.completed_at is not null and s.set_type <> 'warmup'
               and s.weight_kg > 0 and s.reps > 0) as kg
    from workout_set s
    join workout_exercise we on we.id = s.workout_exercise_id
    where we.workout_id in (${idList}) and we.deleted_at is null and s.deleted_at is null
    group by we.workout_id`);
  const recordCounts = await tx.execute<{ workout_id: string; n: string }>(sql`
    select workout_id, count(*) as n from personal_record
    where workout_id in (${idList}) and deleted_at is null
    group by workout_id`);
  const exercises = await tx
    .select({ workoutId: workoutExercise.workoutId, exerciseId: workoutExercise.exerciseId })
    .from(workoutExercise)
    .where(and(inArray(workoutExercise.workoutId, ids), isNull(workoutExercise.deletedAt)))
    .orderBy(asc(workoutExercise.position));
  const labels = await exerciseLabels(
    tx,
    exercises.map((entry) => entry.exerciseId),
  );

  return rows.map((row) => {
    const total = totals.rows.find((entry) => entry.workout_id === row.id);
    const own = exercises.filter((entry) => entry.workoutId === row.id);
    return {
      id: row.id,
      name: row.name,
      routineId: row.routineId,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
      exerciseNames: own.slice(0, 4).map((entry) => labels.get(entry.exerciseId)?.name ?? ''),
      exerciseCount: own.length,
      completedSets: Number(total?.sets ?? 0),
      volumeKg: Math.round(Number(total?.kg ?? 0) * 10) / 10,
      recordCount: Number(recordCounts.rows.find((entry) => entry.workout_id === row.id)?.n ?? 0),
    };
  });
}

/** Trainingstage eines Monats (Berliner Zeit) mit Anzahl der Workouts. */
export async function calendar(tx: Transaction, userId: string, month: string): Promise<Calendar> {
  const first = `${month}-01`;
  const days = await tx.execute<{ day: string; n: string }>(sql`
    select to_char(started_at at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as day, count(*) as n
    from workout
    where user_id = ${userId} and ended_at is not null and deleted_at is null
      and started_at >= (${first}::date)::timestamp at time zone ${TIME_ZONE}
      and started_at < ((${first}::date + interval '1 month')::timestamp at time zone ${TIME_ZONE})
    group by day
    order by day`);
  return { month, days: days.rows.map((row) => ({ date: row.day, workouts: Number(row.n) })) };
}

// --- Prüfen -------------------------------------------------------------------

/** Übungen sichtbar, Werte passend zum Übungstyp. Abgehakte Sätze brauchen alle Pflichtwerte. */
export async function checkWorkout(
  tx: Transaction,
  input: Pick<WorkoutInput, 'exercises' | 'startedAt' | 'endedAt'>,
): Promise<FieldError[]> {
  const errors: FieldError[] = [];
  const latest = Date.now() + CLOCK_SKEW_MS;
  if (Date.parse(input.startedAt) > latest) {
    errors.push({ field: 'startedAt', message: 'Der Start liegt in der Zukunft.' });
  }
  if (input.endedAt !== null && Date.parse(input.endedAt) > latest) {
    errors.push({ field: 'endedAt', message: 'Das Ende liegt in der Zukunft.' });
  }
  const rules = await loadMetricRules(
    tx,
    input.exercises.map((entry) => entry.exerciseId),
  );
  input.exercises.forEach((entry, index) => {
    const exerciseRules = rules.get(entry.exerciseId);
    if (exerciseRules === undefined) {
      errors.push({
        field: `exercises.${String(index)}.exerciseId`,
        message: 'Übung nicht gefunden.',
      });
      return;
    }
    entry.sets.forEach((set, setIndex) => {
      for (const issue of checkMetrics(set.metrics, exerciseRules.rules, {
        complete: set.completed,
      })) {
        errors.push({
          field: `exercises.${String(index)}.sets.${String(setIndex)}.metrics.${issue.key}`,
          message: issue.message,
        });
      }
    });
  });
  return errors;
}

// --- Schreiben ----------------------------------------------------------------

async function writeContent(
  tx: Transaction,
  userId: string,
  workoutId: string,
  exercises: WorkoutInput['exercises'],
): Promise<void> {
  for (const [position, entry] of exercises.entries()) {
    const [row] = await tx
      .insert(workoutExercise)
      .values({
        userId,
        workoutId,
        exerciseId: entry.exerciseId,
        position,
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
      })
      .returning({ id: workoutExercise.id });
    if (row === undefined) throw new Error('Übung nicht gespeichert');
    if (entry.sets.length > 0) {
      await tx.insert(workoutSet).values(
        entry.sets.map((set, setPosition) => ({
          userId,
          workoutExerciseId: row.id,
          position: setPosition,
          setType: set.setType,
          metrics: set.metrics,
          completedAt: set.completed ? now : null,
        })),
      );
    }
  }
}

/** Markiert Übungen und Sätze als gelöscht und gibt die betroffenen Übungs-IDs zurück. */
async function markContentDeleted(
  tx: Transaction,
  userId: string,
  workoutId: string,
): Promise<string[]> {
  const old = await tx
    .update(workoutExercise)
    .set({ deletedAt: now })
    .where(
      and(
        eq(workoutExercise.workoutId, workoutId),
        eq(workoutExercise.userId, userId),
        isNull(workoutExercise.deletedAt),
      ),
    )
    .returning({ id: workoutExercise.id, exerciseId: workoutExercise.exerciseId });
  if (old.length > 0) {
    await tx
      .update(workoutSet)
      .set({ deletedAt: now })
      .where(
        and(
          inArray(
            workoutSet.workoutExerciseId,
            old.map((row) => row.id),
          ),
          isNull(workoutSet.deletedAt),
        ),
      );
  }
  return old.map((row) => row.exerciseId);
}

export type StartResult =
  { created: string } | { existing: string } | { active: string } | { routineMissing: true };

export async function startWorkout(
  tx: Transaction,
  userId: string,
  input: WorkoutStart,
): Promise<StartResult> {
  if (input.id !== undefined) {
    const [found] = await tx
      .select({ id: workout.id })
      .from(workout)
      .where(ownWorkout(userId, input.id));
    if (found !== undefined) return { existing: found.id };
  }
  const active = await activeWorkoutId(tx, userId);
  if (active !== null) return { active };

  const routine = input.routineId === null ? null : await getRoutine(tx, userId, input.routineId);
  if (input.routineId !== null && routine === null) return { routineMissing: true };

  const [row] = await tx
    .insert(workout)
    .values({
      ...(input.id === undefined ? {} : { id: input.id }),
      userId,
      routineId: routine?.id ?? null,
      name: input.name ?? routine?.name ?? 'Freies Training',
      notes: '',
      startedAt: input.startedAt === undefined ? now : new Date(input.startedAt),
    })
    .returning({ id: workout.id });
  if (row === undefined) throw new Error('Workout nicht angelegt');
  if (routine !== null) {
    // Zielwerte der Routine werden zu Vorschlägen, abgehakt ist noch nichts.
    await writeContent(
      tx,
      userId,
      row.id,
      routine.exercises.map((entry) => ({
        exerciseId: entry.exerciseId,
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
        sets: entry.sets.map((set) => ({
          setType: set.setType,
          metrics: set.targetMetrics,
          completed: false,
        })),
      })),
    );
  }
  return { created: row.id };
}

export interface ChangeResult {
  newRecords: StoredRecord[];
  newMilestones: AchievedMilestone[];
}

/** Nach einer Änderung an einem abgeschlossenen Workout: Rekorde und Meilensteine. */
async function afterChange(
  tx: Transaction,
  userId: string,
  workoutId: string,
  exerciseIds: readonly string[],
  finished: boolean,
): Promise<ChangeResult> {
  const added = await recomputeRecords(tx, userId, exerciseIds);
  const newMilestones = finished ? await checkMilestones(tx, userId, workoutId) : [];
  return {
    newRecords: added.filter((record) => record.workoutId === workoutId),
    newMilestones,
  };
}

export const ALREADY_FINISHED = 'Dieses Workout ist schon beendet.';

/**
 * Ersetzt das ganze Workout. null, wenn es nicht existiert. 'finished', wenn
 * ein beendetes wieder laufen sollte: Ein zweites Gerät oder eine verspätete
 * Anfrage hat den Stand von vor dem Ende. Korrekturen mit Ende sind erlaubt.
 */
export async function replaceWorkout(
  tx: Transaction,
  userId: string,
  id: string,
  input: WorkoutInput,
): Promise<ChangeResult | 'finished' | null> {
  await lockSync(tx, userId);
  const [before] = await tx
    .select({ endedAt: workout.endedAt })
    .from(workout)
    .where(ownWorkout(userId, id));
  if (before === undefined) return null;
  if (before.endedAt !== null && input.endedAt === null) return 'finished';
  await tx
    .update(workout)
    .set({
      name: input.name,
      notes: input.notes,
      startedAt: new Date(input.startedAt),
      endedAt: input.endedAt === null ? null : new Date(input.endedAt),
      updatedAt: now,
    })
    .where(ownWorkout(userId, id));
  const oldExercises = await markContentDeleted(tx, userId, id);
  await writeContent(tx, userId, id, input.exercises);
  const wasFinished = before.endedAt !== null;
  const isFinished = input.endedAt !== null;
  if (!wasFinished && !isFinished) return { newRecords: [], newMilestones: [] };
  return afterChange(
    tx,
    userId,
    id,
    [...oldExercises, ...input.exercises.map((entry) => entry.exerciseId)],
    isFinished,
  );
}

/**
 * Legt ein Workout mit der ID der App an (Offline-Sync). Ist es schon
 * abgeschlossen, entstehen Rekorde und Meilensteine wie beim Abschließen.
 */
export async function createWorkout(
  tx: Transaction,
  userId: string,
  id: string,
  routineId: string | null,
  input: WorkoutInput,
): Promise<ChangeResult> {
  await tx.insert(workout).values({
    id,
    userId,
    routineId,
    name: input.name,
    notes: input.notes,
    startedAt: new Date(input.startedAt),
    endedAt: input.endedAt === null ? null : new Date(input.endedAt),
  });
  await writeContent(tx, userId, id, input.exercises);
  if (input.endedAt === null) return { newRecords: [], newMilestones: [] };
  return afterChange(
    tx,
    userId,
    id,
    input.exercises.map((entry) => entry.exerciseId),
    true,
  );
}

export type FinishResult =
  { missing: true } | { noSets: true } | { tooEarly: true } | ({ done: true } & ChangeResult);

export async function finishWorkout(
  tx: Transaction,
  userId: string,
  id: string,
  endedAt: string | undefined,
): Promise<FinishResult> {
  await lockSync(tx, userId);
  const [row] = await tx.select().from(workout).where(ownWorkout(userId, id));
  if (row === undefined) return { missing: true };
  // Schon abgeschlossen: nichts ändern (die App darf erneut senden).
  if (row.endedAt !== null) return { done: true, newRecords: [], newMilestones: [] };
  // Ohne Angabe gilt jetzt. Den Start setzt mitunter die Datenbank mit ihrer Uhr,
  // „jetzt abschließen“ darf trotz kleiner Uhrabweichung nicht davor liegen.
  const end =
    endedAt === undefined
      ? new Date(Math.max(Date.now(), row.startedAt.getTime()))
      : new Date(endedAt);
  if (end.getTime() < row.startedAt.getTime()) return { tooEarly: true };

  const [completed] = (
    await tx.execute<{ n: string }>(sql`
      select count(*) as n from workout_set s
      join workout_exercise we on we.id = s.workout_exercise_id
      where we.workout_id = ${id} and we.deleted_at is null
        and s.deleted_at is null and s.completed_at is not null`)
  ).rows;
  if (Number(completed?.n ?? 0) === 0) return { noSets: true };

  await tx.update(workout).set({ endedAt: end, updatedAt: now }).where(ownWorkout(userId, id));
  const exercises = await tx
    .select({ exerciseId: workoutExercise.exerciseId })
    .from(workoutExercise)
    .where(and(eq(workoutExercise.workoutId, id), isNull(workoutExercise.deletedAt)));
  return {
    done: true,
    ...(await afterChange(
      tx,
      userId,
      id,
      exercises.map((entry) => entry.exerciseId),
      true,
    )),
  };
}

/** Löscht (markiert) das Workout. Rekorde werden neu berechnet, Meilensteine bleiben. */
export async function deleteWorkout(tx: Transaction, userId: string, id: string): Promise<boolean> {
  await lockSync(tx, userId);
  const rows = await tx
    .update(workout)
    .set({ deletedAt: now })
    .where(ownWorkout(userId, id))
    .returning({ endedAt: workout.endedAt });
  const [row] = rows;
  if (row === undefined) return false;
  const exerciseIds = await markContentDeleted(tx, userId, id);
  if (row.endedAt !== null) await recomputeRecords(tx, userId, exerciseIds);
  return true;
}
