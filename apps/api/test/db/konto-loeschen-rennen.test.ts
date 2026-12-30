/**
 * Kontolöschung gegen gleichzeitige Schreibvorgänge (#288, ADR 0019): kein
 * Deadlock, kein 500. RENNEN_LAEUFE=50 wiederholt jeden Fall öfter.
 */
import { TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

const RUNS = Number(process.env['RENNEN_LAEUFE'] ?? '4');

interface Person {
  cookie: string;
  id: string;
}
type Method = 'GET' | 'POST' | 'PUT';

describe.skipIf(!hasDatabase)('Kontolöschung im Wettlauf', { timeout: 600_000 }, () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  let counter = 0;

  beforeAll(async () => {
    t = await createTestDatabase();
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const call = (who: Person, method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: who.cookie },
      // Grenzen je Route zählen nach IP, jeder Lauf braucht eigene.
      remoteAddress: `10.${String(counter >> 8)}.${String(counter & 255)}.1`,
    });
  const ok = async (who: Person, method: Method, url: string, payload?: object) => {
    const response = await call(who, method, url, payload);
    expect(response.statusCode, `${method} ${url} ${response.body}`).toBeLessThan(300);
    return response.json<{ id: string }>();
  };
  const person = async (): Promise<Person & { email: string }> => {
    counter += 1;
    const email = `r${String(counter)}@example.org`;
    return { ...(await signUpAndIn(app, mailer, email)), email };
  };
  const remove = (who: Person) =>
    call(who, 'POST', '/api/auth/delete-user', { password: TEST_PASSWORD });

  const sets = [{ metrics: { weight_kg: 60, reps: 8 }, completed: true }];

  /** Trainer mit Kunde, eigener Übung, zugewiesenen Routinen und einem Workout. */
  const setup = async () => {
    const trainer = await person();
    const client = await person();
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer')`, [
      trainer.id,
    ]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [trainer.id]);
    const linked = await ok(client, 'POST', '/trainer-links', {
      trainerEmail: trainer.email,
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    await ok(trainer, 'POST', `/trainer-links/${linked.id}/accept`, {});
    const exercise = (
      await ok(trainer, 'POST', '/exercises', {
        translations: { de: { name: 'Trainerzug' } },
        exerciseType: 'weight_reps',
      })
    ).id;
    const plan = {
      name: 'Plan',
      exercises: [{ exerciseId: exercise, sets: [{ targetMetrics: { reps: 8 } }] }],
    };
    const assign = () => call(trainer, 'POST', `/trainer/clients/${client.id}/routines`, plan);
    const routineId = (await assign()).json<{ id: string }>().id;
    await assign();
    return { trainer, client, exercise, routineId, plan, assign };
  };
  type Setup = Awaited<ReturnType<typeof setup>>;

  const push = (seen: Setup) =>
    call(seen.client, 'POST', '/sync/push', {
      changes: Array.from({ length: 10 }, () => ({
        type: 'workout',
        id: randomUUID(),
        op: 'put',
        routineId: seen.routineId,
        data: {
          name: 's',
          startedAt: new Date(Date.now() - 3_600_000).toISOString(),
          endedAt: new Date(Date.now() - 1_800_000).toISOString(),
          exercises: [{ exerciseId: seen.exercise, sets }],
        },
      })),
    });

  type Call = () => PromiseLike<{ statusCode: number; body: string }>;
  /** Beide gleichzeitig, abwechselnd um ein paar Millisekunden versetzt. */
  const race = async (seen: Setup, first: Call, second: Call, run: number) => {
    const delay = Math.random() * 25;
    const later = async (request: Call, wait: number) => {
      await sleep(wait);
      return request();
    };
    return Promise.all([
      later(first, run % 2 === 0 ? 0 : delay),
      later(second, run % 2 === 0 ? delay : 0),
    ]);
  };

  const repeat = async (
    other: (seen: Setup) => Call,
    deleted: (seen: Setup) => Person = (seen) => seen.trainer,
  ) => {
    for (let run = 0; run < RUNS; run += 1) {
      const seen = await setup();
      const [gone, parallel] = await race(seen, () => remove(deleted(seen)), other(seen), run);
      expect(gone.statusCode, `Lauf ${String(run)}: ${gone.body}`).toBe(200);
      expect(parallel.statusCode, `Lauf ${String(run)}: ${parallel.body}`).toBeLessThan(500);
      expect(parallel.body, `Lauf ${String(run)}`).not.toContain('Interner Fehler');
    }
  };

  it('Trainer löscht, während der Kunde synchronisiert', async () => {
    await repeat((seen) => () => push(seen));
  });

  it('Trainer löscht, während der Kunde ein Workout startet', async () => {
    await repeat(
      (seen) => () => call(seen.client, 'POST', '/workouts', { routineId: seen.routineId }),
    );
  });

  it('Trainer löscht, während der Kunde die zugewiesene Routine ändert', async () => {
    await repeat(
      (seen) => () => call(seen.client, 'PUT', `/routines/${seen.routineId}`, seen.plan),
    );
  });

  it('Trainer löscht, während er auf einem zweiten Gerät eine Routine zuweist', async () => {
    await repeat((seen) => () => seen.assign());
  });

  it('Trainer und Kunde löschen gleichzeitig', async () => {
    await repeat((seen) => () => remove(seen.client));
  });

  it('Kunde löscht, während sein Gerät synchronisiert', async () => {
    await repeat(
      (seen) => () => push(seen),
      (seen) => seen.client,
    );
  });

  it('die Löschung wartet auf die Sync-Sperren, bevor sie eine Zeile sperrt', async () => {
    const seen = await setup();
    const holder = await t.admin.connect();
    let running: Promise<{ statusCode: number }> | undefined;
    try {
      await holder.query('BEGIN');
      // Als liefe gerade ein Sync des Kunden.
      await holder.query('SELECT pg_advisory_xact_lock(app.sync_lock_key($1))', [seen.client.id]);
      running = remove(seen.trainer).then((response) => response);
      const waiting = `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event = 'advisory'`;
      for (let attempt = 0; (await holder.query(waiting)).rowCount === 0; attempt += 1) {
        expect(attempt).toBeLessThan(200);
        await sleep(25);
      }
      // Keine Zeile ist gesperrt: NOWAIT scheiterte sonst mit 55P03.
      for (const sql of [
        'SELECT 1 FROM session WHERE user_id = $1 FOR UPDATE NOWAIT',
        'SELECT 1 FROM account WHERE user_id = $1 FOR UPDATE NOWAIT',
        'SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE NOWAIT',
      ]) {
        expect((await holder.query(sql, [seen.trainer.id])).rowCount, sql).toBeGreaterThan(0);
      }
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    expect((await running)?.statusCode).toBe(200);
  });
});
