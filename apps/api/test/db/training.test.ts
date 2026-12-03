import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, type Transaction } from '../../src/db/client.ts';
import {
  exercise,
  routine,
  routineExercise,
  routineFolder,
  routineSet,
  workout,
  workoutExercise,
  workoutSet,
} from '../../src/db/schema/index.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

const dbError = async (query: Promise<unknown>): Promise<string> => {
  try {
    await query;
    return 'kein Fehler';
  } catch (error) {
    return (error as { cause?: { message?: string } }).cause?.message ?? String(error);
  }
};

const A = '01938a6e-0000-7000-8000-00000000000a';
const B = '01938a6e-0000-7000-8000-00000000000b';

const TABLES = {
  routine_folder: routineFolder,
  routine,
  routine_exercise: routineExercise,
  routine_set: routineSet,
  workout,
  workout_exercise: workoutExercise,
  workout_set: workoutSet,
} as const;

describe.skipIf(!hasDatabase)('Training: Zugriff nur für den Eigentümer', () => {
  let t: TestDatabase;
  let globalExercise: string;
  let bensExercise: string;
  const ids: Record<string, string> = {};

  const asA = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(t.api.db, A, fn);
  const asB = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(t.api.db, B, fn);

  beforeAll(async () => {
    t = await createTestDatabase();
    await t.admin.query(
      `INSERT INTO "user" (id, name, email) VALUES ($1, 'A', 'a@example.org'), ($2, 'B', 'b@example.org')`,
      [A, B],
    );
    const [global] = await t.migrator.db
      .insert(exercise)
      .values({ source: 'admin' })
      .returning({ id: exercise.id });
    globalExercise = global?.id ?? '';
    const [own] = await asB((tx) =>
      tx.insert(exercise).values({ source: 'user', ownerId: B }).returning({ id: exercise.id }),
    );
    bensExercise = own?.id ?? '';

    // A legt eine vollständige Routine und ein Workout an.
    await asA(async (tx) => {
      const [folder] = await tx
        .insert(routineFolder)
        .values({ userId: A, name: 'Plan' })
        .returning();
      const [r] = await tx
        .insert(routine)
        .values({ userId: A, folderId: folder?.id, name: 'Push' })
        .returning();
      const [re] = await tx
        .insert(routineExercise)
        .values({ userId: A, routineId: r?.id ?? '', exerciseId: globalExercise, position: 1 })
        .returning();
      const [rs] = await tx
        .insert(routineSet)
        .values({
          userId: A,
          routineExerciseId: re?.id ?? '',
          position: 1,
          targetMetrics: { reps: 8 },
        })
        .returning();
      const [w] = await tx
        .insert(workout)
        .values({ userId: A, routineId: r?.id, name: 'Push', startedAt: new Date() })
        .returning();
      const [we] = await tx
        .insert(workoutExercise)
        .values({ userId: A, workoutId: w?.id ?? '', exerciseId: globalExercise, position: 1 })
        .returning();
      const [ws] = await tx
        .insert(workoutSet)
        .values({
          userId: A,
          workoutExerciseId: we?.id ?? '',
          position: 1,
          metrics: { weight_kg: 80, reps: 8 },
        })
        .returning();
      Object.assign(ids, {
        routine_folder: folder?.id,
        routine: r?.id,
        routine_exercise: re?.id,
        routine_set: rs?.id,
        workout: w?.id,
        workout_exercise: we?.id,
        workout_set: ws?.id,
      });
    });
  });

  afterAll(() => t.drop());

  it('der Eigentümer sieht alle seine Zeilen', async () => {
    for (const table of Object.values(TABLES)) {
      expect(await asA((tx) => tx.select().from(table))).toHaveLength(1);
    }
  });

  for (const [name, table] of Object.entries(TABLES)) {
    it(`B kann ${name} von A weder lesen noch ändern noch löschen`, async () => {
      const id = ids[name] ?? '';
      expect(await asB((tx) => tx.select().from(table).where(eq(table.id, id)))).toEqual([]);
      expect(
        await asB((tx) =>
          tx.update(table).set({ deletedAt: new Date() }).where(eq(table.id, id)).returning(),
        ),
      ).toEqual([]);
      expect(await asB((tx) => tx.delete(table).where(eq(table.id, id)).returning())).toEqual([]);
      // Ohne Anmeldung ebenfalls nichts.
      expect(await t.api.db.select().from(table).where(eq(table.id, id))).toEqual([]);
    });
  }

  it('B kann keine Übung an das Workout von A hängen', async () => {
    const workoutId = ids['workout'] ?? '';
    // Mit eigener user_id scheitert der zusammengesetzte Fremdschlüssel.
    expect(
      await dbError(
        asB((tx) =>
          tx
            .insert(workoutExercise)
            .values({ userId: B, workoutId, exerciseId: globalExercise, position: 2 }),
        ),
      ),
    ).toMatch(/foreign key/);
    // Mit fremder user_id scheitert die Policy.
    expect(
      await dbError(
        asB((tx) =>
          tx
            .insert(workoutExercise)
            .values({ userId: A, workoutId, exerciseId: globalExercise, position: 2 }),
        ),
      ),
    ).toMatch(/row-level security/);
  });

  it('A kann die eigene Übung von B nicht verwenden', async () => {
    expect(
      await dbError(
        asA((tx) =>
          tx.insert(workoutExercise).values({
            userId: A,
            workoutId: ids['workout'] ?? '',
            exerciseId: bensExercise,
            position: 2,
          }),
        ),
      ),
    ).toMatch(/row-level security/);
  });

  it('B kann die Zeilen von A nicht auf sich umschreiben', async () => {
    const changed = await asB((tx) =>
      tx
        .update(workout)
        .set({ userId: B })
        .where(eq(workout.id, ids['workout'] ?? ''))
        .returning(),
    );
    expect(changed).toEqual([]);
  });

  describe('Satzwerte und Sync', () => {
    it('leitet Gewicht und Wiederholungen aus metrics ab', async () => {
      const [set] = await asA((tx) => tx.select().from(workoutSet));
      expect(set).toMatchObject({ weightKg: 80, reps: 8, durationS: null });
    });

    it('lehnt unsinnige Werte ab', async () => {
      const insert = (metrics: object) =>
        asA((tx) =>
          tx.insert(workoutSet).values({
            userId: A,
            workoutExerciseId: ids['workout_exercise'] ?? '',
            position: 9,
            metrics,
          }),
        );
      expect(await dbError(insert({ weight_kg: 'viel' }))).toMatch(/invalid input syntax/);
      expect(await dbError(insert({ weight_kg: 5000, reps: 1 }))).toMatch(/gewicht_sinnvoll/);
      expect(await dbError(insert({ reps: -3 }))).toMatch(/wiederholungen_sinnvoll/);
    });

    it('jede Änderung bekommt eine neue Sequenznummer', async () => {
      const before = await asA((tx) => tx.select().from(workout));
      await asA((tx) => tx.update(workout).set({ notes: 'gut' }).where(eq(workout.userId, A)));
      const after = await asA((tx) => tx.select().from(workout));
      expect(after[0]?.serverSeq).toBeGreaterThan(before[0]?.serverSeq ?? Infinity);
      expect(after[0]?.updatedAt.getTime()).toBeGreaterThanOrEqual(
        before[0]?.updatedAt.getTime() ?? 0,
      );
    });

    it('ein Workout kann nicht vor seinem Start enden', async () => {
      expect(
        await dbError(
          asA((tx) =>
            tx.insert(workout).values({
              userId: A,
              name: 'Zeitreise',
              startedAt: new Date('2026-12-03T10:00:00Z'),
              endedAt: new Date('2026-12-03T09:00:00Z'),
            }),
          ),
        ),
      ).toMatch(/workout_zeitraum/);
    });

    it('neue Workouts sind privat', async () => {
      const [w] = await asA((tx) => tx.select({ visibility: workout.visibility }).from(workout));
      expect(w?.visibility).toBe('private');
    });

    it('Messgrößen pro Übungstyp sind hinterlegt', async () => {
      const rows = await asA((tx) =>
        tx.execute<{ metric_key: string }>(
          sql`select metric_key from exercise_type_metric where exercise_type = 'weight_reps' order by position`,
        ),
      );
      expect(rows.rows.map((row) => row.metric_key)).toEqual(['weight_kg', 'reps', 'rpe']);
    });
  });
});
