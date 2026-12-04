/**
 * Offline-Sync (ADR 0008, #82): ganze Einheiten schreiben (Push) und alles
 * seit einem Stand lesen (Pull). Es gelten dieselben Prüfungen wie bei den
 * REST-Routen. Löschen gewinnt: Eine gelöschte Einheit lebt durch einen
 * späteren Push nicht wieder auf.
 */
import type { SyncChange, SyncPull, SyncType } from '@gt/contracts';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import {
  routine,
  routineExercise,
  routineFolder,
  routineSet,
  workout,
  workoutExercise,
  workoutSet,
} from '../db/schema/index.ts';
import type { FieldError } from '../routes/validation.ts';
import {
  checkRoutine,
  createFolder,
  createRoutine,
  deleteFolder,
  deleteRoutine,
  replaceRoutine,
  updateFolder,
} from './routines.ts';
import {
  activeWorkoutId,
  checkWorkout,
  createWorkout,
  deleteWorkout,
  replaceWorkout,
} from './workouts.ts';

export type ChangeOutcome =
  | { status: 'ok' }
  | { status: 'deleted' }
  | { status: 'invalid'; fields: FieldError[] }
  | { status: 'conflict'; error: string };

/** Wie bei POST /routines. */
export const MAX_ROUTINES = 500;

const OK = { status: 'ok' } as const;
const DELETED = { status: 'deleted' } as const;

/** Holt die Sync-Sperre des Nutzers (siehe Migration 0021). */
export async function lockSync(tx: Transaction, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(app.sync_lock_key(${userId}::uuid))`);
}

/** Zustand einer eigenen Einheit: fehlt, gelöscht oder vorhanden. */
async function state(tx: Transaction, userId: string, type: SyncType, id: string) {
  const rows =
    type === 'workout'
      ? await tx
          .select({ deletedAt: workout.deletedAt })
          .from(workout)
          .where(and(eq(workout.id, id), eq(workout.userId, userId)))
      : type === 'routine'
        ? await tx
            .select({ deletedAt: routine.deletedAt })
            .from(routine)
            .where(and(eq(routine.id, id), eq(routine.userId, userId)))
        : await tx
            .select({ deletedAt: routineFolder.deletedAt })
            .from(routineFolder)
            .where(and(eq(routineFolder.id, id), eq(routineFolder.userId, userId)));
  const [row] = rows;
  if (row === undefined) return 'missing' as const;
  return row.deletedAt === null ? ('present' as const) : ('deleted' as const);
}

const NOT_YOURS = { status: 'conflict', error: 'Diese ID ist schon vergeben.' } as const;

/** Eine Änderung anwenden. Läuft in eigener Transaktion, Fehler betreffen nur diese. */
export async function applyChange(
  tx: Transaction,
  userId: string,
  change: SyncChange,
): Promise<ChangeOutcome> {
  await lockSync(tx, userId);
  const current = await state(tx, userId, change.type, change.id);
  if (current === 'deleted') return DELETED;

  if (change.op === 'delete') {
    if (current === 'missing') return DELETED;
    if (change.type === 'workout') await deleteWorkout(tx, userId, change.id);
    else if (change.type === 'routine') await deleteRoutine(tx, userId, change.id);
    else await deleteFolder(tx, userId, change.id);
    return DELETED;
  }

  if (change.type === 'workout') {
    const fields = await checkWorkout(tx, change.data);
    if (fields.length > 0) return { status: 'invalid', fields };
    if (current === 'present') {
      return (await replaceWorkout(tx, userId, change.id, change.data)) === null ? NOT_YOURS : OK;
    }
    if (change.data.endedAt === null) {
      const active = await activeWorkoutId(tx, userId);
      if (active !== null) return { status: 'conflict', error: 'Es läuft schon ein Workout.' };
    }
    // Eine gelöschte oder fremde Routine verknüpfen wir nicht.
    const routineId =
      change.routineId !== null &&
      (await state(tx, userId, 'routine', change.routineId)) === 'present'
        ? change.routineId
        : null;
    await createWorkout(tx, userId, change.id, routineId, change.data);
    return OK;
  }

  if (change.type === 'routine') {
    const fields = await checkRoutine(tx, userId, change.data);
    if (fields.length > 0) return { status: 'invalid', fields };
    if (current === 'present') {
      return (await replaceRoutine(tx, userId, change.id, change.data)) ? OK : NOT_YOURS;
    }
    if ((await countRoutines(tx, userId)) >= MAX_ROUTINES) {
      return { status: 'conflict', error: `Höchstens ${String(MAX_ROUTINES)} Routinen.` };
    }
    await createRoutine(tx, userId, change.data, change.id);
    return OK;
  }

  if (current === 'present') {
    return (await updateFolder(tx, userId, change.id, change.data)) === null ? NOT_YOURS : OK;
  }
  await createFolder(tx, userId, change.data, change.id);
  return OK;
}

async function countRoutines(tx: Transaction, userId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<string>`count(*)` })
    .from(routine)
    .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)));
  return Number(row?.n ?? 0);
}

// --- Pull ---------------------------------------------------------------------

interface Changed {
  type: SyncType;
  id: string;
  seq: number;
}

/** Einheiten mit Änderungen nach since, auch über Übungen und Sätze. */
async function changedRoots(tx: Transaction, userId: string, since: number): Promise<Changed[]> {
  const rows = await tx.execute<{ type: SyncType; id: string; seq: string }>(sql`
    select type, id, max(seq) as seq from (
      select 'folder' as type, id, server_seq as seq from routine_folder
        where user_id = ${userId} and server_seq > ${since}
      union all
      select 'routine', id, server_seq from routine
        where user_id = ${userId} and server_seq > ${since}
      union all
      select 'routine', routine_id, server_seq from routine_exercise
        where user_id = ${userId} and server_seq > ${since}
      union all
      select 'routine', re.routine_id, rs.server_seq from routine_set rs
        join routine_exercise re on re.id = rs.routine_exercise_id
        where rs.user_id = ${userId} and rs.server_seq > ${since}
      union all
      select 'workout', id, server_seq from workout
        where user_id = ${userId} and server_seq > ${since}
      union all
      select 'workout', workout_id, server_seq from workout_exercise
        where user_id = ${userId} and server_seq > ${since}
      union all
      select 'workout', we.workout_id, ws.server_seq from workout_set ws
        join workout_exercise we on we.id = ws.workout_exercise_id
        where ws.user_id = ${userId} and ws.server_seq > ${since}
    ) changes
    group by type, id
    order by max(seq), type, id`);
  return rows.rows.map((row) => ({ type: row.type, id: row.id, seq: Number(row.seq) }));
}

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

async function loadWorkouts(tx: Transaction, ids: string[]) {
  if (ids.length === 0) return { present: [], deleted: [] };
  const roots = await tx.select().from(workout).where(inArray(workout.id, ids));
  const live = roots.filter((row) => row.deletedAt === null);
  const exercises =
    live.length === 0
      ? []
      : await tx
          .select()
          .from(workoutExercise)
          .where(
            and(
              inArray(
                workoutExercise.workoutId,
                live.map((row) => row.id),
              ),
              isNull(workoutExercise.deletedAt),
            ),
          )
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
                exercises.map((row) => row.id),
              ),
              isNull(workoutSet.deletedAt),
            ),
          )
          .orderBy(asc(workoutSet.position));
  return {
    deleted: roots.filter((row) => row.deletedAt !== null).map((row) => row.id),
    present: live.map((row) => ({
      id: row.id,
      routineId: row.routineId,
      name: row.name,
      notes: row.notes,
      startedAt: row.startedAt.toISOString(),
      endedAt: iso(row.endedAt),
      exercises: exercises
        .filter((entry) => entry.workoutId === row.id)
        .map((entry) => ({
          exerciseId: entry.exerciseId,
          supersetGroup: entry.supersetGroup,
          restSeconds: entry.restSeconds,
          notes: entry.notes,
          sets: sets
            .filter((set) => set.workoutExerciseId === entry.id)
            .map((set) => ({
              setType: set.setType,
              metrics: set.metrics as Record<string, number>,
              completed: set.completedAt !== null,
            })),
        })),
    })),
  };
}

async function loadRoutines(tx: Transaction, ids: string[]) {
  if (ids.length === 0) return { present: [], deleted: [] };
  const roots = await tx.select().from(routine).where(inArray(routine.id, ids));
  const live = roots.filter((row) => row.deletedAt === null);
  const exercises =
    live.length === 0
      ? []
      : await tx
          .select()
          .from(routineExercise)
          .where(
            and(
              inArray(
                routineExercise.routineId,
                live.map((row) => row.id),
              ),
              isNull(routineExercise.deletedAt),
            ),
          )
          .orderBy(asc(routineExercise.position));
  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select()
          .from(routineSet)
          .where(
            and(
              inArray(
                routineSet.routineExerciseId,
                exercises.map((row) => row.id),
              ),
              isNull(routineSet.deletedAt),
            ),
          )
          .orderBy(asc(routineSet.position));
  return {
    deleted: roots.filter((row) => row.deletedAt !== null).map((row) => row.id),
    present: live.map((row) => ({
      id: row.id,
      name: row.name,
      notes: row.notes,
      folderId: row.folderId,
      assignedByTrainer: row.assignedByTrainerId !== null,
      exercises: exercises
        .filter((entry) => entry.routineId === row.id)
        .map((entry) => ({
          exerciseId: entry.exerciseId,
          supersetGroup: entry.supersetGroup,
          restSeconds: entry.restSeconds,
          notes: entry.notes,
          sets: sets
            .filter((set) => set.routineExerciseId === entry.id)
            .map((set) => ({
              setType: set.setType,
              targetMetrics: set.targetMetrics as Record<string, number>,
            })),
        })),
    })),
  };
}

async function loadFolders(tx: Transaction, ids: string[]) {
  if (ids.length === 0) return { present: [], deleted: [] };
  const rows = await tx.select().from(routineFolder).where(inArray(routineFolder.id, ids));
  return {
    deleted: rows.filter((row) => row.deletedAt !== null).map((row) => row.id),
    present: rows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({ id: row.id, name: row.name, position: row.position })),
  };
}

export async function pull(
  tx: Transaction,
  userId: string,
  since: number,
  limit: number,
): Promise<SyncPull> {
  // Laufende Schreibvorgänge des Nutzers erst fertig werden lassen (Migration 0021).
  await lockSync(tx, userId);
  const changed = await changedRoots(tx, userId, since);
  const page = changed.slice(0, limit);
  const ids = (type: SyncType) =>
    page.filter((entry) => entry.type === type).map((entry) => entry.id);
  const [folders, routines, workouts] = [
    await loadFolders(tx, ids('folder')),
    await loadRoutines(tx, ids('routine')),
    await loadWorkouts(tx, ids('workout')),
  ];
  return {
    folders: folders.present,
    routines: routines.present,
    workouts: workouts.present,
    deleted: [
      ...folders.deleted.map((id) => ({ type: 'folder' as const, id })),
      ...routines.deleted.map((id) => ({ type: 'routine' as const, id })),
      ...workouts.deleted.map((id) => ({ type: 'workout' as const, id })),
    ],
    next: page.at(-1)?.seq ?? since,
    more: changed.length > page.length,
  };
}
