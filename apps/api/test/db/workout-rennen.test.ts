/**
 * Gleichzeitige Schreibwege auf dasselbe Workout (#291). Alle sperren erst den
 * Nutzer, dann die Zeile. Sperrt einer andersherum, bricht PostgreSQL wegen
 * eines Deadlocks eine der beiden Anfragen ab (500).
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

/** Je Weg. Ohne die Sperre traf etwa jede zehnte Runde, /sync/push erlaubt 30. */
const ROUNDS = 25;

describe.skipIf(!hasDatabase)('Rennen gegen eine Sichtbarkeitsänderung', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  let cookie: string;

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
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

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
  ])('%s und Sichtbarkeit gleichzeitig: kein Deadlock', async (_name, write) => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = randomUUID();
      expect((await call('POST', '/workouts', { id, startedAt })).statusCode).toBe(201);
      expect((await call('PUT', `/workouts/${id}`, content())).statusCode).toBe(200);
      const visibility = () => call('PUT', `/workouts/${id}/visibility`, { visibility: 'private' });
      // Abwechselnd zuerst, damit beide Reihenfolgen vorkommen.
      const responses = await Promise.all(
        round % 2 === 0 ? [write(id), visibility()] : [visibility(), write(id)],
      );
      for (const response of responses) {
        // 404: Das Löschen war vor der Sichtbarkeit dran.
        expect([200, 204, 404]).toContain(response.statusCode);
        expect(response.body).not.toContain('"status":"invalid"');
      }
      await call('DELETE', `/workouts/${id}`);
    }
  });
});
