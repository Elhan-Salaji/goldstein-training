import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, type Transaction } from '../../src/db/client.ts';
import {
  block,
  bodyMeasurement,
  consent,
  exercise,
  follow,
  milestoneDefinition,
  profile,
  report,
  workout,
  workoutComment,
  workoutExercise,
  workoutLike,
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

const ANNA = '01938a6e-0000-7000-8000-0000000000d1';
const FOLGER = '01938a6e-0000-7000-8000-0000000000d2';
const FREMD = '01938a6e-0000-7000-8000-0000000000d3';
const STOERER = '01938a6e-0000-7000-8000-0000000000d4';
const ADMIN = '01938a6e-0000-7000-8000-0000000000d5';

describe.skipIf(!hasDatabase)('Community', () => {
  let t: TestDatabase;
  const w: Record<'public' | 'followers' | 'private', string> = {
    public: '',
    followers: '',
    private: '',
  };

  const as =
    (who: string) =>
    <T>(fn: (tx: Transaction) => Promise<T>) =>
      asUser(t.api.db, who, fn);

  /** Welche Workouts (nach Sichtbarkeit) und wie viele Sätze sieht dieser Nutzer von Anna? */
  const sees = async (who: string) => {
    const workouts = await as(who)((tx) =>
      tx.select({ visibility: workout.visibility }).from(workout).where(eq(workout.userId, ANNA)),
    );
    const sets = await as(who)((tx) =>
      tx.select().from(workoutSet).where(eq(workoutSet.userId, ANNA)),
    );
    return { workouts: workouts.map((row) => row.visibility).sort(), sets: sets.length };
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    await t.admin.query(
      `INSERT INTO "user" (id, name, email) VALUES
        ($1, 'Anna', 'anna@example.org'), ($2, 'Folger', 'f@example.org'),
        ($3, 'Fremd', 'x@example.org'), ($4, 'Störer', 's@example.org'), ($5, 'Admin', 'a@example.org')`,
      [ANNA, FOLGER, FREMD, STOERER, ADMIN],
    );
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [ADMIN]);
    const [ex] = await t.migrator.db
      .insert(exercise)
      .values({ source: 'admin' })
      .returning({ id: exercise.id });

    await as(ANNA)(async (tx) => {
      await tx.insert(profile).values({ userId: ANNA, username: 'anna', displayName: 'Anna' });
      for (const vis of ['public', 'followers', 'private'] as const) {
        const [row] = await tx
          .insert(workout)
          .values({ userId: ANNA, name: vis, startedAt: new Date(), visibility: vis })
          .returning();
        const [we] = await tx
          .insert(workoutExercise)
          .values({ userId: ANNA, workoutId: row?.id ?? '', exerciseId: ex?.id ?? '', position: 1 })
          .returning();
        await tx.insert(workoutSet).values({
          userId: ANNA,
          workoutExerciseId: we?.id ?? '',
          position: 1,
          metrics: { reps: 10 },
        });
        w[vis] = row?.id ?? '';
      }
      await tx.insert(consent).values({ userId: ANNA, purpose: 'health_data', version: '1' });
      await tx
        .insert(bodyMeasurement)
        .values({ userId: ANNA, measuredAt: new Date(), metricKey: 'body_weight_kg', value: 60 });
    });
  });

  afterAll(() => t.drop());

  describe('Sichtbarkeit von Workouts', () => {
    it('ohne Anmeldung sieht man nichts', async () => {
      expect(await t.api.db.select().from(workout)).toEqual([]);
    });

    it('Fremde sehen nur öffentliche Workouts mit ihren Sätzen', async () => {
      expect(await sees(FREMD)).toEqual({ workouts: ['public'], sets: 1 });
    });

    it('bei privatem Profil wartet die Folge-Anfrage, bis Anna annimmt', async () => {
      await as(FOLGER)((tx) => tx.insert(follow).values({ followerId: FOLGER, followeeId: ANNA }));
      expect(await sees(FOLGER)).toEqual({ workouts: ['public'], sets: 1 });

      // Der Folger kann sich nicht selbst annehmen.
      const self = await as(FOLGER)((tx) =>
        tx
          .update(follow)
          .set({ status: 'accepted' })
          .where(eq(follow.followerId, FOLGER))
          .returning(),
      );
      expect(self).toEqual([]);

      await as(ANNA)((tx) =>
        tx.update(follow).set({ status: 'accepted' }).where(eq(follow.followerId, FOLGER)),
      );
      expect(await sees(FOLGER)).toEqual({ workouts: ['followers', 'public'], sets: 2 });
    });

    it('private Workouts sieht niemand außer Anna', async () => {
      expect(await sees(ANNA)).toEqual({ workouts: ['followers', 'private', 'public'], sets: 3 });
      expect((await sees(ADMIN)).workouts).not.toContain('private');
    });

    it('bei öffentlichem Profil ist eine Folge sofort angenommen', async () => {
      await as(ANNA)((tx) =>
        tx.update(profile).set({ privacy: 'public' }).where(eq(profile.userId, ANNA)),
      );
      const [row] = await as(FREMD)((tx) =>
        tx.insert(follow).values({ followerId: FREMD, followeeId: ANNA }).returning(),
      );
      expect(row?.status).toBe('accepted');
      // Den Status kann niemand frei setzen.
      expect(
        await dbError(
          as(STOERER)((tx) =>
            tx
              .insert(follow)
              .values({ followerId: STOERER, followeeId: FREMD, status: 'accepted' }),
          ),
        ),
      ).toBe('kein Fehler');
      const [forced] = await as(STOERER)((tx) =>
        tx.select().from(follow).where(eq(follow.followerId, STOERER)),
      );
      expect(forced?.status).toBe('pending');
    });

    it('Körperdaten sieht kein Follower, auch nicht bei öffentlichem Profil', async () => {
      expect(await as(FOLGER)((tx) => tx.select().from(bodyMeasurement))).toEqual([]);
    });
  });

  describe('Blockieren', () => {
    it('blendet alles aus und beendet Follows in beide Richtungen', async () => {
      await as(STOERER)((tx) =>
        tx.insert(follow).values({ followerId: STOERER, followeeId: ANNA }),
      );
      // Annas Profil ist inzwischen öffentlich: Folgen ist sofort angenommen.
      expect((await sees(STOERER)).workouts).toEqual(['followers', 'public']);

      await as(ANNA)((tx) => tx.insert(block).values({ blockerId: ANNA, blockedId: STOERER }));
      expect(await sees(STOERER)).toEqual({ workouts: [], sets: 0 });
      expect(
        await as(STOERER)((tx) => tx.select().from(profile).where(eq(profile.userId, ANNA))),
      ).toEqual([]);
      expect(
        await t.migrator.db
          .select()
          .from(follow)
          .where(and(eq(follow.followerId, STOERER), eq(follow.followeeId, ANNA))),
      ).toEqual([]);
      expect(
        await dbError(
          as(STOERER)((tx) => tx.insert(follow).values({ followerId: STOERER, followeeId: ANNA })),
        ),
      ).toMatch(/row-level security/);
    });
  });

  describe('Likes, Kommentare, Meldungen', () => {
    it('Likes und Kommentare nur bei sichtbaren Workouts', async () => {
      await as(FREMD)((tx) =>
        tx.insert(workoutLike).values({ workoutId: w.public, userId: FREMD }),
      );
      expect(
        await dbError(
          as(FREMD)((tx) => tx.insert(workoutLike).values({ workoutId: w.private, userId: FREMD })),
        ),
      ).toMatch(/row-level security/);
      expect(
        await dbError(
          as(STOERER)((tx) =>
            tx
              .insert(workoutComment)
              .values({ workoutId: w.public, authorId: STOERER, body: 'Hallo' }),
          ),
        ),
      ).toMatch(/row-level security/);
    });

    it('Admins blenden Kommentare aus, Autoren ändern nichts', async () => {
      const [comment] = await as(FREMD)((tx) =>
        tx
          .insert(workoutComment)
          .values({ workoutId: w.public, authorId: FREMD, body: 'Stark!' })
          .returning(),
      );
      const id = comment?.id ?? '';
      expect(
        await dbError(
          as(FREMD)((tx) =>
            tx.update(workoutComment).set({ body: 'Geändert' }).where(eq(workoutComment.id, id)),
          ),
        ),
      ).toMatch(/permission denied/);

      await as(ADMIN)((tx) =>
        tx
          .update(workoutComment)
          .set({ moderationStatus: 'hidden' })
          .where(eq(workoutComment.id, id)),
      );
      expect(await as(FOLGER)((tx) => tx.select().from(workoutComment))).toEqual([]);
      expect(await as(FREMD)((tx) => tx.select().from(workoutComment))).toHaveLength(1);

      // Anna darf Kommentare unter eigenen Workouts löschen.
      const deleted = await as(ANNA)((tx) =>
        tx.delete(workoutComment).where(eq(workoutComment.id, id)).returning(),
      );
      expect(deleted).toHaveLength(1);
    });

    it('Meldungen sehen nur Meldende und Admins', async () => {
      await as(FREMD)((tx) =>
        tx
          .insert(report)
          .values({ reporterId: FREMD, targetType: 'workout', targetId: w.public, reason: 'Spam' }),
      );
      expect(await as(ANNA)((tx) => tx.select().from(report))).toEqual([]);
      expect(await as(ADMIN)((tx) => tx.select().from(report))).toHaveLength(1);
      expect(
        await dbError(as(FREMD)((tx) => tx.update(report).set({ status: 'dismissed' }))),
      ).toMatch(/permission denied|row-level security|Nur Grund und Begründung|^kein Fehler$/);
      const [still] = await as(ADMIN)((tx) => tx.select().from(report));
      expect(still?.status).toBe('open');
    });
  });

  describe('Profile und Meilensteine', () => {
    it('Benutzernamen sind eindeutig ohne Rücksicht auf Großschreibung', async () => {
      expect(
        await dbError(
          as(FREMD)((tx) =>
            tx.insert(profile).values({ userId: FREMD, username: 'ANNA', displayName: 'x' }),
          ),
        ),
      ).toMatch(/profil_name_eindeutig/);
    });

    it('Meilensteine legen nur Admins an, inaktive sehen Nutzer nicht', async () => {
      expect(
        await dbError(
          as(FREMD)((tx) =>
            tx
              .insert(milestoneDefinition)
              .values({ key: 'x', name: 'x', rule: { metric: 'workout_count' } }),
          ),
        ),
      ).toMatch(/row-level security/);
      await as(ADMIN)((tx) =>
        tx.insert(milestoneDefinition).values([
          {
            key: 'erstes',
            name: 'Erstes Workout',
            rule: { metric: 'workout_count', threshold: 1 },
          },
          {
            key: 'alt',
            name: 'Alt',
            rule: { metric: 'workout_count', threshold: 5 },
            active: false,
          },
        ]),
      );
      const rows = await as(FREMD)((tx) =>
        tx
          .select({ key: milestoneDefinition.key })
          .from(milestoneDefinition)
          // Nur die eigenen, der Grundstock aus Migration 0032 kommt dazu.
          .where(inArray(milestoneDefinition.key, ['erstes', 'alt'])),
      );
      expect(rows).toEqual([{ key: 'erstes' }]);
    });
  });
});
