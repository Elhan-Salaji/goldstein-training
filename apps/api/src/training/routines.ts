/**
 * Routinen und Ordner des angemeldeten Nutzers. Alle Abfragen filtern
 * zusätzlich auf user_id = Nutzer: Trainer dürfen per RLS mitlesen, über
 * diese Routen sieht aber jeder nur seine eigenen (Trainer-Routen: Phase 5).
 *
 * Gelöscht wird nur markiert (deleted_at), damit die Offline-Sync (ADR 0008)
 * davon erfährt. Beim Speichern einer Routine werden die alten Übungen und
 * Sätze als gelöscht markiert und neu angelegt.
 */
import type { Folder, RoutineDetail, RoutineInput, RoutineSummary } from '@gt/contracts';
import { checkMetrics } from '@gt/domain';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { routine, routineExercise, routineFolder, routineSet } from '../db/schema/index.ts';
import { exerciseLabels, routineExerciseTypes } from '../exercises/repository.ts';
import type { FieldError } from '../routes/validation.ts';
import { loadMetricRules } from './metric-rules.ts';
import { lockSync } from './sync-lock.ts';

const now = sql`now()`;

// --- Ordner -------------------------------------------------------------------

const ownFolder = (userId: string, id: string) =>
  and(eq(routineFolder.id, id), eq(routineFolder.userId, userId), isNull(routineFolder.deletedAt));

export async function listFolders(tx: Transaction, userId: string): Promise<Folder[]> {
  return tx
    .select({ id: routineFolder.id, name: routineFolder.name, position: routineFolder.position })
    .from(routineFolder)
    .where(and(eq(routineFolder.userId, userId), isNull(routineFolder.deletedAt)))
    .orderBy(asc(routineFolder.position), asc(routineFolder.name));
}

export async function createFolder(
  tx: Transaction,
  userId: string,
  input: { name: string; position: number },
  /** Vergibt die App beim Offline-Sync. */
  id?: string,
): Promise<Folder> {
  const [row] = await tx
    .insert(routineFolder)
    .values({ ...(id === undefined ? {} : { id }), userId, ...input })
    .returning({
      id: routineFolder.id,
      name: routineFolder.name,
      position: routineFolder.position,
    });
  if (row === undefined) throw new Error('Ordner nicht angelegt');
  return row;
}

export async function updateFolder(
  tx: Transaction,
  userId: string,
  id: string,
  input: { name?: string | undefined; position?: number | undefined },
): Promise<Folder | null> {
  await lockSync(tx, userId);
  const [row] = await tx
    .update(routineFolder)
    .set({
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.position === undefined ? {} : { position: input.position }),
    })
    .where(ownFolder(userId, id))
    .returning({
      id: routineFolder.id,
      name: routineFolder.name,
      position: routineFolder.position,
    });
  return row ?? null;
}

/** Die Routinen im Ordner bleiben erhalten und landen ohne Ordner. */
export async function deleteFolder(tx: Transaction, userId: string, id: string): Promise<boolean> {
  await lockSync(tx, userId);
  const rows = await tx
    .update(routineFolder)
    .set({ deletedAt: now })
    .where(ownFolder(userId, id))
    .returning({ id: routineFolder.id });
  if (rows.length === 0) return false;
  await tx
    .update(routine)
    .set({ folderId: null })
    .where(and(eq(routine.folderId, id), eq(routine.userId, userId)));
  return true;
}

// --- Routinen -----------------------------------------------------------------

const ownRoutine = (userId: string, id: string) =>
  and(eq(routine.id, id), eq(routine.userId, userId), isNull(routine.deletedAt));

export async function listRoutines(tx: Transaction, userId: string): Promise<RoutineSummary[]> {
  const routines = await tx
    .select()
    .from(routine)
    .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)))
    .orderBy(desc(routine.updatedAt));
  const ids = routines.map((row) => row.id);
  const exercises =
    ids.length === 0
      ? []
      : await tx
          .select({ routineId: routineExercise.routineId, exerciseId: routineExercise.exerciseId })
          .from(routineExercise)
          .where(and(inArray(routineExercise.routineId, ids), isNull(routineExercise.deletedAt)))
          .orderBy(asc(routineExercise.position));
  const labels = await exerciseLabels(
    tx,
    exercises.map((row) => row.exerciseId),
  );
  return routines.map((row) => {
    const own = exercises.filter((entry) => entry.routineId === row.id);
    return {
      id: row.id,
      name: row.name,
      folderId: row.folderId,
      exerciseNames: own.slice(0, 4).map((entry) => labels.get(entry.exerciseId)?.name ?? ''),
      exerciseCount: own.length,
      assignedByTrainer: row.assignedByTrainerId !== null,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function getRoutine(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<RoutineDetail | null> {
  const [row] = await tx.select().from(routine).where(ownRoutine(userId, id));
  if (row === undefined) return null;
  const exercises = await tx
    .select()
    .from(routineExercise)
    .where(and(eq(routineExercise.routineId, id), isNull(routineExercise.deletedAt)))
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
                exercises.map((entry) => entry.id),
              ),
              isNull(routineSet.deletedAt),
            ),
          )
          .orderBy(asc(routineSet.position));
  const labels = await exerciseLabels(
    tx,
    exercises.map((entry) => entry.exerciseId),
  );
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    folderId: row.folderId,
    assignedByTrainer: row.assignedByTrainerId !== null,
    updatedAt: row.updatedAt.toISOString(),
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
          .filter((set) => set.routineExerciseId === entry.id)
          .map((set) => ({
            id: set.id,
            setType: set.setType,
            targetMetrics: set.targetMetrics as Record<string, number>,
          })),
      };
    }),
  };
}

/** Übungen müssen sichtbar sein, Zielwerte zum Übungstyp passen, der Ordner dem Nutzer gehören. */
export async function checkRoutine(
  tx: Transaction,
  userId: string,
  input: RoutineInput,
  /**
   * Bestehende Routine: Was in ihr steckt, bleibt speicherbar, auch eine Übung,
   * die der Speichernde selbst nicht sieht (früherer Trainer).
   */
  routineId?: string,
): Promise<FieldError[]> {
  const errors: FieldError[] = [];
  if (input.folderId !== null) {
    const [folder] = await tx
      .select({ id: routineFolder.id })
      .from(routineFolder)
      .where(ownFolder(userId, input.folderId));
    if (folder === undefined) errors.push({ field: 'folderId', message: 'Ordner nicht gefunden.' });
  }
  const rules = await loadMetricRules(
    tx,
    input.exercises.map((entry) => entry.exerciseId),
    routineId === undefined ? [] : await routineExerciseTypes(tx, routineId),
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
      for (const issue of checkMetrics(set.targetMetrics, exerciseRules.rules, {
        complete: false,
      })) {
        errors.push({
          field: `exercises.${String(index)}.sets.${String(setIndex)}.targetMetrics.${issue.key}`,
          message: issue.message,
        });
      }
    });
  });
  return errors;
}

async function writeContent(
  tx: Transaction,
  userId: string,
  routineId: string,
  input: RoutineInput,
): Promise<void> {
  for (const [position, entry] of input.exercises.entries()) {
    const [row] = await tx
      .insert(routineExercise)
      .values({
        userId,
        routineId,
        exerciseId: entry.exerciseId,
        position,
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
      })
      .returning({ id: routineExercise.id });
    if (row === undefined) throw new Error('Übung nicht gespeichert');
    if (entry.sets.length > 0) {
      await tx.insert(routineSet).values(
        entry.sets.map((set, setPosition) => ({
          userId,
          routineExerciseId: row.id,
          position: setPosition,
          setType: set.setType,
          targetMetrics: set.targetMetrics,
        })),
      );
    }
  }
}

async function markContentDeleted(tx: Transaction, userId: string, routineId: string) {
  const old = await tx
    .update(routineExercise)
    .set({ deletedAt: now })
    .where(
      and(
        eq(routineExercise.routineId, routineId),
        eq(routineExercise.userId, userId),
        isNull(routineExercise.deletedAt),
      ),
    )
    .returning({ id: routineExercise.id });
  if (old.length > 0) {
    await tx
      .update(routineSet)
      .set({ deletedAt: now })
      .where(
        and(
          inArray(
            routineSet.routineExerciseId,
            old.map((row) => row.id),
          ),
          isNull(routineSet.deletedAt),
        ),
      );
  }
}

export async function createRoutine(
  tx: Transaction,
  userId: string,
  input: RoutineInput,
  /** Vergibt die App beim Offline-Sync. */
  id?: string,
): Promise<string> {
  const [row] = await tx
    .insert(routine)
    .values({
      ...(id === undefined ? {} : { id }),
      userId,
      name: input.name,
      notes: input.notes,
      folderId: input.folderId,
    })
    .returning({ id: routine.id });
  if (row === undefined) throw new Error('Routine nicht angelegt');
  await writeContent(tx, userId, row.id, input);
  return row.id;
}

/**
 * Trainer weist dem Kunden eine Routine zu. Sie gehört dem Kunden, der Trainer
 * darf sie danach weiter bearbeiten (RLS: assigned_by_trainer_id).
 */
export async function assignRoutine(
  tx: Transaction,
  trainerId: string,
  clientId: string,
  input: RoutineInput,
): Promise<string | null> {
  // Beide Sperren in der Reihenfolge der Kontolöschung (ADR 0019). Wurde das
  // Konto des Trainers inzwischen gelöscht, ist auch die Betreuung weg.
  await tx.execute(sql`select pg_advisory_xact_lock(key) from (
    select app.sync_lock_key(id) as key from unnest(array[${trainerId}, ${clientId}]::uuid[]) as id
    order by 1) as ordered`);
  const link = await tx.execute<{ active: boolean }>(
    sql`select app.is_active_trainer_of(${clientId}::uuid) as active`,
  );
  if (link.rows[0]?.active !== true) return null;
  const [row] = await tx
    .insert(routine)
    .values({
      userId: clientId,
      name: input.name,
      notes: input.notes,
      folderId: null,
      assignedByTrainerId: trainerId,
    })
    .returning({ id: routine.id });
  if (row === undefined) throw new Error('Routine nicht zugewiesen');
  await writeContent(tx, clientId, row.id, input);
  return row.id;
}

export async function replaceRoutine(
  tx: Transaction,
  userId: string,
  id: string,
  input: RoutineInput,
): Promise<boolean> {
  await lockSync(tx, userId);
  const rows = await tx
    .update(routine)
    .set({ name: input.name, notes: input.notes, folderId: input.folderId })
    .where(ownRoutine(userId, id))
    .returning({ id: routine.id });
  if (rows.length === 0) return false;
  await markContentDeleted(tx, userId, id);
  await writeContent(tx, userId, id, input);
  return true;
}

export async function moveRoutine(
  tx: Transaction,
  userId: string,
  id: string,
  folderId: string | null,
): Promise<boolean> {
  await lockSync(tx, userId);
  const rows = await tx
    .update(routine)
    .set({ folderId })
    .where(ownRoutine(userId, id))
    .returning({ id: routine.id });
  return rows.length > 0;
}

export async function deleteRoutine(tx: Transaction, userId: string, id: string): Promise<boolean> {
  await lockSync(tx, userId);
  const rows = await tx
    .update(routine)
    .set({ deletedAt: now })
    .where(ownRoutine(userId, id))
    .returning({ id: routine.id });
  if (rows.length === 0) return false;
  await markContentDeleted(tx, userId, id);
  return true;
}

/** Kopie als eigene Routine, z. B. um eine Trainer-Routine abzuwandeln. */
export async function copyRoutine(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<string | null> {
  const source = await getRoutine(tx, userId, id);
  if (source === null) return null;
  const [row] = await tx
    .insert(routine)
    .values({
      userId,
      name: `${source.name} (Kopie)`.slice(0, 100),
      notes: source.notes,
      folderId: source.folderId,
      sourceRoutineId: source.id,
    })
    .returning({ id: routine.id });
  if (row === undefined) throw new Error('Kopie nicht angelegt');
  await writeContent(tx, userId, row.id, {
    name: source.name,
    notes: source.notes,
    folderId: source.folderId,
    exercises: source.exercises.map((entry) => ({
      exerciseId: entry.exerciseId,
      supersetGroup: entry.supersetGroup,
      restSeconds: entry.restSeconds,
      notes: entry.notes,
      sets: entry.sets.map((set) => ({ setType: set.setType, targetMetrics: set.targetMetrics })),
    })),
  });
  return row.id;
}
