import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

interface Json {
  id?: string;
  name?: string;
  folderId?: string | null;
  exerciseCount?: number;
  exercises?: { name?: string; sets?: { targetMetrics?: object }[] }[];
  fields?: { field: string }[];
}

describe.skipIf(!hasDatabase)('Routinen-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  let bensOwnExercise: string;
  const mailer = new MemoryMailer();
  const cookies = { anna: '', ben: '' };

  const call = (
    who: keyof typeof cookies,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });

  const push = (exerciseId: string, targetMetrics: object = { weight_kg: 80, reps: 5 }) => ({
    name: 'Oberkörper Push',
    exercises: [{ exerciseId, restSeconds: 120, sets: [{ targetMetrics }, { targetMetrics }] }],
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

    const config = testConfig();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    await app.ready();
    cookies.anna = (await signUpAndIn(app, mailer, 'anna@example.org')).cookie;
    cookies.ben = (await signUpAndIn(app, mailer, 'ben@example.org')).cookie;
    const own = await call('ben', 'POST', '/exercises', {
      translations: { de: { name: 'Bens Geheimübung' } },
      exerciseType: 'duration',
    });
    bensOwnExercise = (own.json() as Json).id ?? '';
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('ohne Anmeldung 401', async () => {
    const response = await app.inject({ method: 'GET', url: '/routines' });
    expect(response.statusCode).toBe(401);
  });

  let routineId: string;
  let folderId: string;

  it('legt eine Routine mit Zielwerten an', async () => {
    const response = await call('anna', 'POST', '/routines', push(bench));
    expect(response.statusCode).toBe(201);
    const body = response.json() as Json;
    expect(body).toMatchObject({
      name: 'Oberkörper Push',
      exercises: [{ name: 'Bankdrücken LH', sets: [{ targetMetrics: { weight_kg: 80 } }, {}] }],
    });
    routineId = body.id ?? '';
  });

  it('prüft Zielwerte gegen den Übungstyp', async () => {
    const response = await call('anna', 'POST', '/routines', push(bench, { distance_m: 100 }));
    expect(response.statusCode).toBe(400);
    expect((response.json() as Json).fields?.[0]?.field).toBe(
      'exercises.0.sets.0.targetMetrics.distance_m',
    );
    const badReps = await call('anna', 'POST', '/routines', push(bench, { reps: 2.5 }));
    expect(badReps.statusCode).toBe(400);
  });

  it('fremde eigene Übungen lassen sich nicht einbauen (IDOR)', async () => {
    const response = await call('anna', 'POST', '/routines', push(bensOwnExercise, {}));
    expect(response.statusCode).toBe(400);
    expect((response.json() as Json).fields?.[0]?.field).toBe('exercises.0.exerciseId');
  });

  it('Ordner: anlegen, Routine hineinlegen, Ordner löschen behält die Routine', async () => {
    const folder = await call('anna', 'POST', '/routine-folders', { name: 'Kraft' });
    folderId = (folder.json() as Json).id ?? '';
    const moved = await call('anna', 'PATCH', `/routines/${routineId}/folder`, { folderId });
    expect(moved.statusCode).toBe(204);
    expect(((await call('anna', 'GET', `/routines/${routineId}`)).json() as Json).folderId).toBe(
      folderId,
    );
    expect((await call('anna', 'DELETE', `/routine-folders/${folderId}`)).statusCode).toBe(204);
    const after = (await call('anna', 'GET', `/routines/${routineId}`)).json() as Json;
    expect(after.folderId).toBeNull();
  });

  it('Ben sieht, ändert, kopiert und löscht nichts von Anna (IDOR)', async () => {
    expect((await call('ben', 'GET', '/routines')).json()).toEqual([]);
    for (const [method, url, body] of [
      ['GET', `/routines/${routineId}`, undefined],
      ['PUT', `/routines/${routineId}`, push(bench)],
      ['PATCH', `/routines/${routineId}/folder`, { folderId: null }],
      ['POST', `/routines/${routineId}/copy`, undefined],
      ['DELETE', `/routines/${routineId}`, undefined],
    ] as const) {
      expect((await call('ben', method, url, body)).statusCode, `${method} ${url}`).toBe(404);
    }
    const bensFolder = await call('ben', 'POST', '/routine-folders', { name: 'Ben' });
    const bensFolderId = (bensFolder.json() as Json).id ?? '';
    // Anna kann ihre Routine nicht in Bens Ordner legen.
    const foreign = await call('anna', 'PATCH', `/routines/${routineId}/folder`, {
      folderId: bensFolderId,
    });
    expect(foreign.statusCode).toBe(400);
    const viaPut = await call('anna', 'PUT', `/routines/${routineId}`, {
      ...push(bench),
      folderId: bensFolderId,
    });
    expect(viaPut.statusCode).toBe(400);
    expect((await call('anna', 'DELETE', `/routine-folders/${bensFolderId}`)).statusCode).toBe(404);
  });

  it('PUT ersetzt die Routine, alte Sätze bleiben als gelöscht markiert (Sync)', async () => {
    const response = await call('anna', 'PUT', `/routines/${routineId}`, {
      name: 'Push schwer',
      exercises: [{ exerciseId: bench, sets: [{ targetMetrics: { weight_kg: 85, reps: 3 } }] }],
    });
    expect(response.json()).toMatchObject({ name: 'Push schwer', exercises: [{ sets: [{}] }] });
    const { rows } = await t.admin.query<{ live: string; deleted: string }>(
      `SELECT count(*) FILTER (WHERE deleted_at IS NULL)::text AS live,
              count(*) FILTER (WHERE deleted_at IS NOT NULL)::text AS deleted
         FROM routine_set`,
    );
    expect(rows[0]).toEqual({ live: '1', deleted: '2' });
  });

  it('kopiert und löscht', async () => {
    const copy = await call('anna', 'POST', `/routines/${routineId}/copy`);
    expect(copy.statusCode).toBe(201);
    expect((copy.json() as Json).name).toBe('Push schwer (Kopie)');
    expect((await call('anna', 'DELETE', `/routines/${routineId}`)).statusCode).toBe(204);
    const list = (await call('anna', 'GET', '/routines')).json() as Json[];
    expect(list.map((entry) => entry.name)).toEqual(['Push schwer (Kopie)']);
    expect(list[0]?.exerciseCount).toBe(1);
  });
});
