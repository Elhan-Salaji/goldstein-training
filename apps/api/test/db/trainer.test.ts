import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, type Transaction } from '../../src/db/client.ts';
import {
  bodyMeasurement,
  consent,
  exercise,
  routine,
  trainerClientLink,
  trainerFeedback,
  workout,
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

const KUNDE = '01938a6e-0000-7000-8000-0000000000c1';
const TRAINER = '01938a6e-0000-7000-8000-0000000000c2';
const FREMDER_TRAINER = '01938a6e-0000-7000-8000-0000000000c3';
const NUTZER = '01938a6e-0000-7000-8000-0000000000c4';

describe.skipIf(!hasDatabase)('Einwilligungen, Körperdaten und Trainerzugriff', () => {
  let t: TestDatabase;
  let kundenWorkout: string;
  let sharingConsent: string;
  let linkId: string;

  const as =
    (who: string) =>
    <T>(fn: (tx: Transaction) => Promise<T>) =>
      asUser(t.api.db, who, fn);
  const kunde = as(KUNDE);
  const trainer = as(TRAINER);
  const fremder = as(FREMDER_TRAINER);

  const grant = (purpose: 'terms' | 'health_data' | 'trainer_sharing', who = KUNDE) =>
    as(who)(async (tx) => {
      const [row] = await tx
        .insert(consent)
        .values({ userId: who, purpose, version: '2026-12' })
        .returning({ id: consent.id });
      return row?.id ?? '';
    });

  const measure = () =>
    kunde((tx) =>
      tx.insert(bodyMeasurement).values({
        userId: KUNDE,
        measuredAt: new Date(),
        metricKey: 'body_weight_kg',
        value: 82.5,
      }),
    );

  const trainerSees = async (who = trainer) => ({
    workouts: (await who((tx) => tx.select().from(workout).where(eq(workout.userId, KUNDE))))
      .length,
    body: (
      await who((tx) => tx.select().from(bodyMeasurement).where(eq(bodyMeasurement.userId, KUNDE)))
    ).length,
  });

  beforeAll(async () => {
    t = await createTestDatabase();
    await t.admin.query(
      `INSERT INTO "user" (id, name, email) VALUES
        ($1, 'Kunde', 'k@example.org'), ($2, 'Trainer', 't@example.org'),
        ($3, 'Fremd', 'f@example.org'), ($4, 'Nutzer', 'n@example.org')`,
      [KUNDE, TRAINER, FREMDER_TRAINER, NUTZER],
    );
    await t.admin.query(
      `INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer'), ($2, 'trainer')`,
      [TRAINER, FREMDER_TRAINER],
    );
    await t.migrator.db.insert(exercise).values({ source: 'admin' });
    const [w] = await kunde((tx) =>
      tx
        .insert(workout)
        .values({ userId: KUNDE, name: 'Beine', startedAt: new Date() })
        .returning(),
    );
    kundenWorkout = w?.id ?? '';
  });

  afterAll(() => t.drop());

  describe('Körperdaten', () => {
    it('ohne Einwilligung health_data lassen sie sich nicht speichern', async () => {
      expect(await dbError(measure())).toMatch(/row-level security/);
    });

    it('mit Einwilligung ja, nach Widerruf nicht mehr, Löschen bleibt möglich', async () => {
      const id = await grant('health_data');
      await measure();
      await kunde((tx) =>
        tx.update(consent).set({ revokedAt: new Date() }).where(eq(consent.id, id)),
      );
      expect(await dbError(measure())).toMatch(/row-level security/);
      const deleted = await kunde((tx) =>
        tx.delete(bodyMeasurement).where(eq(bodyMeasurement.userId, KUNDE)).returning(),
      );
      expect(deleted).toHaveLength(1);
      await grant('health_data');
      await measure();
    });

    it('andere Nutzer sehen sie nicht', async () => {
      expect(await as(NUTZER)((tx) => tx.select().from(bodyMeasurement))).toEqual([]);
    });
  });

  describe('Einwilligungen', () => {
    it('lassen sich weder umschreiben noch löschen noch zurücknehmen', async () => {
      const id = await grant('terms');
      expect(
        await dbError(
          kunde((tx) => tx.update(consent).set({ version: 'alt' }).where(eq(consent.id, id))),
        ),
      ).toMatch(/permission denied/);
      expect(await dbError(kunde((tx) => tx.delete(consent).where(eq(consent.id, id))))).toMatch(
        /permission denied/,
      );
      await kunde((tx) =>
        tx.update(consent).set({ revokedAt: new Date() }).where(eq(consent.id, id)),
      );
      const undo = await kunde((tx) =>
        tx.update(consent).set({ revokedAt: null }).where(eq(consent.id, id)).returning(),
      );
      expect(undo).toEqual([]);
    });

    it('Zeitpunkte setzt die Datenbank, nicht der Client', async () => {
      const [row] = await kunde((tx) =>
        tx
          .insert(consent)
          .values({
            userId: KUNDE,
            purpose: 'privacy',
            version: '1',
            grantedAt: new Date('2000-01-01T00:00:00Z'),
          })
          .returning(),
      );
      expect(row?.grantedAt.getUTCFullYear()).toBeGreaterThan(2000);
    });

    it('niemand erteilt Einwilligungen für andere', async () => {
      expect(
        await dbError(
          as(NUTZER)((tx) =>
            tx.insert(consent).values({ userId: KUNDE, purpose: 'trainer_sharing', version: 'x' }),
          ),
        ),
      ).toMatch(/row-level security/);
    });
  });

  describe('Trainer-Verknüpfung', () => {
    it('Anfrage nur an Trainer und nur mit eigener Einwilligung trainer_sharing', async () => {
      sharingConsent = await grant('trainer_sharing');
      const healthConsent = await grant('health_data');
      const request = (trainerId: string, consentId: string) =>
        kunde((tx) =>
          tx
            .insert(trainerClientLink)
            .values({ trainerId, clientId: KUNDE, consentId })
            .returning({ id: trainerClientLink.id }),
        );

      expect(await dbError(request(NUTZER, sharingConsent))).toMatch(/row-level security/);
      expect(await dbError(request(TRAINER, healthConsent))).toMatch(/row-level security/);
      const fremdeEinwilligung = await grant('trainer_sharing', NUTZER);
      expect(await dbError(request(TRAINER, fremdeEinwilligung))).toMatch(/row-level security/);

      const [link] = await request(TRAINER, sharingConsent);
      linkId = link?.id ?? '';
      expect(await dbError(request(TRAINER, sharingConsent))).toMatch(/verknuepfung_offen/);
    });

    it('vor der Annahme sieht der Trainer nichts, der Kunde kann nicht selbst annehmen', async () => {
      expect(await trainerSees()).toEqual({ workouts: 0, body: 0 });
      expect(
        await dbError(
          kunde((tx) =>
            tx
              .update(trainerClientLink)
              .set({ status: 'active' })
              .where(eq(trainerClientLink.id, linkId)),
          ),
        ),
      ).toMatch(/nicht erlaubt/);
    });

    it('nach der Annahme liest der Trainer Workouts und Körperdaten, ein fremder Trainer nicht', async () => {
      await trainer((tx) =>
        tx
          .update(trainerClientLink)
          .set({ status: 'active' })
          .where(eq(trainerClientLink.id, linkId)),
      );
      expect(await trainerSees()).toEqual({ workouts: 1, body: 1 });
      expect(await trainerSees(fremder)).toEqual({ workouts: 0, body: 0 });
    });

    it('der Trainer ändert keine Workouts des Kunden', async () => {
      const changed = await trainer((tx) =>
        tx
          .update(workout)
          .set({ name: 'geändert' })
          .where(eq(workout.id, kundenWorkout))
          .returning(),
      );
      expect(changed).toEqual([]);
    });

    it('Feedback schreibt nur der verknüpfte Trainer, lesen Trainer und Kunde', async () => {
      await trainer((tx) =>
        tx.insert(trainerFeedback).values({
          workoutId: kundenWorkout,
          clientId: KUNDE,
          trainerId: TRAINER,
          body: 'Sauber!',
        }),
      );
      expect(
        await dbError(
          fremder((tx) =>
            tx.insert(trainerFeedback).values({
              workoutId: kundenWorkout,
              clientId: KUNDE,
              trainerId: FREMDER_TRAINER,
              body: 'Spam',
            }),
          ),
        ),
      ).toMatch(/row-level security/);
      expect(await kunde((tx) => tx.select().from(trainerFeedback))).toHaveLength(1);
      expect(await as(NUTZER)((tx) => tx.select().from(trainerFeedback))).toEqual([]);
    });

    it('der Trainer weist Routinen zu und bearbeitet nur diese', async () => {
      await trainer((tx) =>
        tx
          .insert(routine)
          .values({ userId: KUNDE, name: 'Vom Trainer', assignedByTrainerId: TRAINER }),
      );
      const [eigene] = await kunde((tx) =>
        tx.insert(routine).values({ userId: KUNDE, name: 'Eigene' }).returning(),
      );
      expect((await kunde((tx) => tx.select().from(routine))).map((r) => r.name).sort()).toEqual([
        'Eigene',
        'Vom Trainer',
      ]);
      const changed = await trainer((tx) =>
        tx
          .update(routine)
          .set({ name: 'übernommen' })
          .where(eq(routine.id, eigene?.id ?? ''))
          .returning(),
      );
      expect(changed).toEqual([]);
    });

    it('widerruft der Kunde die Einwilligung, endet der Zugriff sofort', async () => {
      await kunde((tx) =>
        tx.update(consent).set({ revokedAt: new Date() }).where(eq(consent.id, sharingConsent)),
      );
      expect(await trainerSees()).toEqual({ workouts: 0, body: 0 });
    });

    it('ohne Trainerrolle kein Zugriff, beendete Verknüpfungen bleiben beendet', async () => {
      // Neue Einwilligung und Verknüpfung, dann Rolle entziehen.
      const neu = await grant('trainer_sharing');
      await kunde((tx) =>
        tx
          .update(trainerClientLink)
          .set({ status: 'ended' })
          .where(eq(trainerClientLink.id, linkId)),
      );
      const [link] = await kunde((tx) =>
        tx
          .insert(trainerClientLink)
          .values({ trainerId: TRAINER, clientId: KUNDE, consentId: neu })
          .returning(),
      );
      await trainer((tx) =>
        tx
          .update(trainerClientLink)
          .set({ status: 'active' })
          .where(eq(trainerClientLink.id, link?.id ?? '')),
      );
      expect((await trainerSees()).workouts).toBe(1);

      await t.admin.query(`DELETE FROM user_role WHERE user_id = $1 AND role = 'trainer'`, [
        TRAINER,
      ]);
      expect(await trainerSees()).toEqual({ workouts: 0, body: 0 });

      expect(
        await dbError(
          kunde((tx) =>
            tx
              .update(trainerClientLink)
              .set({ status: 'active' })
              .where(and(eq(trainerClientLink.id, linkId))),
          ),
        ),
      ).toMatch(/nicht erlaubt/);
    });
  });
});
