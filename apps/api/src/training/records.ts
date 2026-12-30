/**
 * Persönliche Rekorde neu berechnen (ADR 0009). Nach jeder Änderung an einem
 * abgeschlossenen Workout rechnet @gt/domain die Rekorde der betroffenen
 * Übungen aus dem ganzen Verlauf neu. Gespeichert wird nur der Unterschied,
 * damit die Offline-Sync wenig zu übertragen hat.
 */
import { type ExerciseType, type LoggedSet, recordHistory, type RecordEntry } from '@gt/domain';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { ownExerciseTypes } from '../exercises/repository.ts';
import {
  exercise,
  personalRecord,
  workout,
  workoutExercise,
  workoutSet,
} from '../db/schema/index.ts';

export interface StoredRecord {
  exerciseId: string;
  type: RecordEntry['type'];
  value: number;
  setId: string | null;
  workoutId: string;
}

const key = (exerciseId: string, type: string, workoutId: string) =>
  `${exerciseId}|${type}|${workoutId}`;

/** Zählende Sätze abgeschlossener, nicht gelöschter Workouts. */
export async function loadSets(tx: Transaction, userId: string, exerciseIds: readonly string[]) {
  return tx
    .select({
      exerciseId: workoutExercise.exerciseId,
      workoutId: workout.id,
      startedAt: workout.startedAt,
      id: workoutSet.id,
      setType: workoutSet.setType,
      completedAt: workoutSet.completedAt,
      weightKg: workoutSet.weightKg,
      reps: workoutSet.reps,
      durationS: workoutSet.durationS,
      distanceM: workoutSet.distanceM,
      metrics: workoutSet.metrics,
    })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .where(
      and(
        eq(workout.userId, userId),
        inArray(workoutExercise.exerciseId, [...exerciseIds]),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        isNull(workoutExercise.deletedAt),
        isNull(workoutSet.deletedAt),
      ),
    )
    .orderBy(workout.startedAt, workoutExercise.position, workoutSet.position);
}

/**
 * Rechnet die Rekorde der Übungen neu und gibt die neu hinzugekommenen zurück
 * (für den Hinweis „neuer Rekord“ nach dem Abschließen).
 */
export async function recomputeRecords(
  tx: Transaction,
  userId: string,
  exerciseIds: readonly string[],
): Promise<StoredRecord[]> {
  const ids = [...new Set(exerciseIds)];
  if (ids.length === 0) return [];

  const types = await tx
    .select({ id: exercise.id, exerciseType: exercise.exerciseType })
    .from(exercise)
    .where(inArray(exercise.id, ids));
  // Ohne den Typ gälten die Rekorde einer fremden Übung als veraltet.
  const found = new Set(types.map((row) => row.id));
  types.push(
    ...(await ownExerciseTypes(
      tx,
      ids.filter((id) => !found.has(id)),
    )),
  );
  const sets = await loadSets(tx, userId, ids);

  const wanted = new Map<string, StoredRecord & { achievedAt: Date; supersededAt: Date | null }>();
  for (const { id: exerciseId, exerciseType } of types) {
    const byWorkout = new Map<string, { at: Date; sets: LoggedSet[] }>();
    for (const row of sets) {
      if (row.exerciseId !== exerciseId) continue;
      let entry = byWorkout.get(row.workoutId);
      if (entry === undefined) {
        entry = { at: row.startedAt, sets: [] };
        byWorkout.set(row.workoutId, entry);
      }
      entry.sets.push({
        id: row.id,
        setType: row.setType,
        completed: row.completedAt !== null,
        weightKg: row.weightKg,
        reps: row.reps,
        durationS: row.durationS,
        distanceM: row.distanceM,
      });
    }
    const history = recordHistory(
      exerciseType as ExerciseType,
      [...byWorkout].map(([workoutId, entry]) => ({ workoutId, ...entry })),
    );
    for (const record of history) {
      wanted.set(key(exerciseId, record.type, record.workoutId), {
        exerciseId,
        type: record.type,
        value: record.value,
        setId: record.setId,
        workoutId: record.workoutId,
        achievedAt: record.achievedAt,
        supersededAt: record.supersededAt,
      });
    }
  }

  const existing = await tx
    .select()
    .from(personalRecord)
    .where(
      and(
        eq(personalRecord.userId, userId),
        inArray(personalRecord.exerciseId, ids),
        isNull(personalRecord.deletedAt),
      ),
    );

  const outdated: string[] = [];
  for (const row of existing) {
    const target =
      row.workoutId === null ? undefined : wanted.get(key(row.exerciseId, row.type, row.workoutId));
    if (target === undefined || target.value !== row.value) {
      outdated.push(row.id);
      continue;
    }
    wanted.delete(key(row.exerciseId, row.type, row.workoutId ?? ''));
    const superseded = target.supersededAt?.getTime() ?? null;
    if (
      row.workoutSetId !== target.setId ||
      (row.supersededAt?.getTime() ?? null) !== superseded ||
      row.achievedAt.getTime() !== target.achievedAt.getTime()
    ) {
      await tx
        .update(personalRecord)
        .set({
          workoutSetId: target.setId,
          achievedAt: target.achievedAt,
          supersededAt: target.supersededAt,
          updatedAt: sql`now()`,
        })
        .where(eq(personalRecord.id, row.id));
    }
  }
  if (outdated.length > 0) {
    await tx
      .update(personalRecord)
      .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
      .where(inArray(personalRecord.id, outdated));
  }

  const added = [...wanted.values()];
  if (added.length > 0) {
    await tx.insert(personalRecord).values(
      added.map((record) => ({
        userId,
        exerciseId: record.exerciseId,
        type: record.type,
        value: record.value,
        workoutSetId: record.setId,
        workoutId: record.workoutId,
        achievedAt: record.achievedAt,
        supersededAt: record.supersededAt,
      })),
    );
  }
  return added.map(({ exerciseId, type, value, setId, workoutId }) => ({
    exerciseId,
    type,
    value,
    setId,
    workoutId,
  }));
}

/** Rekorde, die in einem Workout aufgestellt wurden (auch später abgelöste). */
export async function recordsOfWorkout(
  tx: Transaction,
  userId: string,
  workoutId: string,
): Promise<StoredRecord[]> {
  const rows = await tx
    .select({
      exerciseId: personalRecord.exerciseId,
      type: personalRecord.type,
      value: personalRecord.value,
      setId: personalRecord.workoutSetId,
    })
    .from(personalRecord)
    .where(
      and(
        eq(personalRecord.userId, userId),
        eq(personalRecord.workoutId, workoutId),
        isNull(personalRecord.deletedAt),
      ),
    );
  return rows.map((row) => ({ ...row, workoutId }));
}
