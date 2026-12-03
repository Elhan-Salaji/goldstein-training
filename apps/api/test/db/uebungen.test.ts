import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser } from '../../src/db/client.ts';
import { exercise, exerciseTranslation, muscle } from '../../src/db/schema/index.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

/** Drizzle verpackt Postgres-Fehler, die Ursache steht in cause. */
const dbError = async (query: Promise<unknown>): Promise<string> => {
  try {
    await query;
    return 'kein Fehler';
  } catch (error) {
    return (error as { cause?: { message?: string } }).cause?.message ?? String(error);
  }
};

describe.skipIf(!hasDatabase)('Übungen', () => {
  let t: TestDatabase;
  const anna = '01938a6e-0000-7000-8000-0000000000a1';
  const ben = '01938a6e-0000-7000-8000-0000000000b1';
  const chef = '01938a6e-0000-7000-8000-0000000000c1';
  let globalId: string;

  beforeAll(async () => {
    t = await createTestDatabase();
    for (const [id, email] of [
      [anna, 'anna@example.org'],
      [ben, 'ben@example.org'],
      [chef, 'chef@example.org'],
    ]) {
      await t.admin.query(`INSERT INTO "user" (id, name, email) VALUES ($1, 'Test', $2)`, [
        id,
        email,
      ]);
    }
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [chef]);

    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    await importExercises(t.migrator.db, [item]);
    const [row] = await t.migrator.db.select({ id: exercise.id }).from(exercise);
    globalId = row?.id ?? '';
  });

  afterAll(() => t.drop());

  describe('wger-Import', () => {
    it('legt Übung, Übersetzungen, Muskeln und Geräte an', async () => {
      const { rows } = await t.admin.query<{ n: string }>(`
        SELECT (SELECT count(*) FROM exercise)::text || '/' ||
               (SELECT count(*) FROM exercise_translation)::text || '/' ||
               (SELECT count(*) FROM exercise_muscle)::text || '/' ||
               (SELECT count(*) FROM exercise_equipment)::text AS n`);
      expect(rows[0]?.n).toBe('1/2/2/2');
    });

    it('ist wiederholbar und behält die ID', async () => {
      const item = transformExercise({ ...bankdruecken, license_author: 'neuer-autor' }, licenses);
      if (item === null) throw new Error('Fixture ungültig');
      const result = await importExercises(t.migrator.db, [item]);
      expect(result).toEqual({ created: 0, updated: 1 });
      const rows = await t.migrator.db.select().from(exercise);
      expect(rows.map((row) => [row.id, row.licenseAuthor])).toEqual([[globalId, 'neuer-autor']]);
    });

    it('überschreibt keinen von Hand gesetzten Übungstyp', async () => {
      await t.migrator.db
        .update(exercise)
        .set({ exerciseType: 'weighted_bodyweight', exerciseTypeManual: true });
      const item = transformExercise(bankdruecken, licenses);
      if (item === null) throw new Error('Fixture ungültig');
      await importExercises(t.migrator.db, [item]);
      const [row] = await t.migrator.db.select().from(exercise);
      expect(row?.exerciseType).toBe('weighted_bodyweight');
    });
  });

  describe('Zugriff', () => {
    it('ohne Anmeldung sieht man keine Übungen und keine Stammdaten', async () => {
      expect(await t.api.db.select().from(exercise)).toEqual([]);
      expect(await t.api.db.select().from(muscle)).toEqual([]);
    });

    it('angemeldet sieht man globale Übungen mit Übersetzungen', async () => {
      const rows = await asUser(t.api.db, anna, (tx) =>
        tx
          .select({ name: exerciseTranslation.name })
          .from(exerciseTranslation)
          .where(eq(exerciseTranslation.locale, 'de')),
      );
      expect(rows).toEqual([{ name: 'Bankdrücken LH' }]);
    });

    it('eigene Übungen sieht nur der Eigentümer', async () => {
      const [own] = await asUser(t.api.db, anna, (tx) =>
        tx
          .insert(exercise)
          .values({ ownerId: anna, source: 'user', exerciseType: 'duration' })
          .returning({ id: exercise.id }),
      );
      await asUser(t.api.db, anna, (tx) =>
        tx
          .insert(exerciseTranslation)
          .values({ exerciseId: own?.id ?? '', locale: 'de', name: 'Annas Plank' }),
      );

      const fuerBen = await asUser(t.api.db, ben, (tx) =>
        tx.select({ name: exerciseTranslation.name }).from(exerciseTranslation),
      );
      expect(fuerBen.map((row) => row.name)).not.toContain('Annas Plank');

      const fuerAnna = await asUser(t.api.db, anna, (tx) =>
        tx.select({ name: exerciseTranslation.name }).from(exerciseTranslation),
      );
      expect(fuerAnna.map((row) => row.name)).toContain('Annas Plank');
    });

    it('niemand legt Übungen für andere an oder gibt sich als global aus', async () => {
      expect(
        await dbError(
          asUser(t.api.db, ben, (tx) =>
            tx.insert(exercise).values({ ownerId: anna, source: 'user' }),
          ),
        ),
      ).toMatch(/row-level security/);
      expect(
        await dbError(
          asUser(t.api.db, ben, (tx) => tx.insert(exercise).values({ source: 'admin' })),
        ),
      ).toMatch(/row-level security/);
    });

    it('Nutzer können globale Übungen und ihre Texte nicht ändern', async () => {
      const changed = await asUser(t.api.db, ben, (tx) =>
        tx.update(exercise).set({ status: 'hidden' }).where(eq(exercise.id, globalId)).returning(),
      );
      expect(changed).toEqual([]);
      const renamed = await asUser(t.api.db, ben, (tx) =>
        tx
          .update(exerciseTranslation)
          .set({ name: 'Gehackt' })
          .where(eq(exerciseTranslation.exerciseId, globalId))
          .returning(),
      );
      expect(renamed).toEqual([]);
    });

    it('Admins ändern globale Übungen, ausgeblendete sieht dann nur der Admin', async () => {
      const changed = await asUser(t.api.db, chef, (tx) =>
        tx.update(exercise).set({ status: 'hidden' }).where(eq(exercise.id, globalId)).returning(),
      );
      expect(changed).toHaveLength(1);

      const fuerBen = await asUser(t.api.db, ben, (tx) =>
        tx.select().from(exercise).where(eq(exercise.id, globalId)),
      );
      expect(fuerBen).toEqual([]);
      const fuerChef = await asUser(t.api.db, chef, (tx) =>
        tx.select().from(exercise).where(eq(exercise.id, globalId)),
      );
      expect(fuerChef).toHaveLength(1);
    });
  });
});
