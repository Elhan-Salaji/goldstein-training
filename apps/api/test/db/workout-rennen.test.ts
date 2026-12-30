/**
 * Gleichzeitige Schreibwege auf dasselbe Workout (#291). Alle sperren erst den
 * Nutzer, dann die Zeile. Sperrt einer andersherum, bricht PostgreSQL wegen
 * eines Deadlocks eine der beiden Anfragen ab (500).
 *
 * Die Reihenfolge wird nicht dem Zufall überlassen: Der Test hält die
 * Nutzersperre, bis erst der Schreibweg und dann die Sichtbarkeit auf sie
 * warten. Hält die Sichtbarkeit dabei schon die Zeile, entsteht beim
 * Freigeben sicher ein Deadlock.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

/** Unter Last dauern Aufbau der Anfragen und Sperren mehrere Sekunden. */
const TIMEOUT_MS = 60_000;

describe.skipIf(!hasDatabase)('Rennen gegen eine Sichtbarkeitsänderung', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  let cookie: string;
  let userId: string;

  const call = (method: 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie },
    });

  const startedAt = new Date(Date.now() - 3_600_000).toISOString();
  const content = () => ({
    name: 'Push',
    startedAt,
    endedAt: null,
    exercises: [
      { exerciseId: bench, sets: [{ metrics: { weight_kg: 80, reps: 5 }, completed: true }] },
    ],
  });

  beforeAll(async () => {
    t = await createTestDatabase();
    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    await importExercises(t.migrator.db, [item]);
    const { rows } = await t.admin.query<{ id: string }>(`SELECT id FROM exercise`);
    bench = rows[0]?.id ?? '';
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000' });
    const mailer = new MemoryMailer();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    await app.ready();
    cookie = (await signUpAndIn(app, mailer, 'renn@example.org')).cookie;
    const users = await t.admin.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = 'renn@example.org'`,
    );
    userId = users.rows[0]?.id ?? '';
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  /** Wartet, bis so viele Transaktionen auf eine Nutzersperre warten. */
  const waiting = (count: number) =>
    vi.waitFor(
      async () => {
        const { rows } = await t.admin.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted
             AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        );
        expect(rows[0]?.n).toBe(count);
      },
      { timeout: TIMEOUT_MS / 2, interval: 20 },
    );

  it.each([
    ['Speichern', (id: string) => call('PUT', `/workouts/${id}`, content())],
    ['Abschließen', (id: string) => call('POST', `/workouts/${id}/finish`, {})],
    ['Löschen', (id: string) => call('DELETE', `/workouts/${id}`)],
    [
      'Sync-Push',
      (id: string) =>
        call('POST', '/sync/push', {
          changes: [{ type: 'workout', op: 'put', id, data: content() }],
        }),
    ],
  ])(
    '%s und Sichtbarkeit gleichzeitig: kein Deadlock',
    async (_name, write) => {
      const id = randomUUID();
      const requests: ReturnType<typeof call>[] = [];
      const blocker = await t.admin.connect();
      try {
        expect((await call('POST', '/workouts', { id, startedAt })).statusCode).toBe(201);
        expect((await call('PUT', `/workouts/${id}`, content())).statusCode).toBe(200);
        await blocker.query('BEGIN');
        await blocker.query('SELECT pg_advisory_xact_lock(app.sync_lock_key($1::uuid))', [userId]);
        // Erst mit then() geht die Anfrage wirklich los.
        requests.push(write(id).then((response) => response));
        await waiting(1);
        requests.push(
          call('PUT', `/workouts/${id}/visibility`, { visibility: 'private' }).then(
            (response) => response,
          ),
        );
        await waiting(2);
        await blocker.query('COMMIT');
        const [written, visibility] = await Promise.all(requests);
        expect([200, 204]).toContain(written?.statusCode);
        expect(written?.body).not.toContain('"status":"invalid"');
        // 404: Das Löschen war vor der Sichtbarkeit dran.
        expect([200, 404]).toContain(visibility?.statusCode);
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await Promise.allSettled(requests);
        // Sonst liefe das Workout weiter und die nächsten Fälle scheiterten mit.
        await call('DELETE', `/workouts/${id}`);
      }
    },
    TIMEOUT_MS,
  );
});
