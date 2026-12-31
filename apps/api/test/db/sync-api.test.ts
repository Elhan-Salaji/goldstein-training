import { randomUUID } from 'node:crypto';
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

interface Result {
  type: string;
  id: string;
  status: string;
  error?: string;
  fields?: { field: string; message: string }[];
}
interface Pull {
  folders: { id: string; name: string }[];
  routines: { id: string; folderId: string | null; exercises: { sets: unknown[] }[] }[];
  workouts: {
    id: string;
    endedAt: string | null;
    exercises: { sets: { completed: boolean }[] }[];
  }[];
  deleted: { type: string; id: string }[];
  next: number;
  more: boolean;
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe.skipIf(!hasDatabase)('Sync-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  const cookies = { anna: '', ben: '' };

  const call = (
    who: keyof typeof cookies | null,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, ...(who === null ? {} : { cookie: cookies[who] }) },
    });
  const push = async (who: keyof typeof cookies, changes: object[]) => {
    const response = await call(who, 'POST', '/sync/push', { changes });
    expect(response.statusCode).toBe(200);
    return (response.json() as { results: Result[] }).results;
  };
  const pull = async (who: keyof typeof cookies, since = 0, limit = 100) =>
    (
      await call(who, 'GET', `/sync/pull?since=${String(since)}&limit=${String(limit)}`)
    ).json() as Pull;

  const ids = { folder: randomUUID(), routine: randomUUID(), workout: randomUUID() };
  const workoutData = (endedAt: string | null) => ({
    name: 'Push',
    startedAt: hoursAgo(2),
    endedAt,
    exercises: [
      {
        exerciseId: bench,
        sets: [
          { setType: 'warmup', metrics: { weight_kg: 40, reps: 10 }, completed: true },
          { metrics: { weight_kg: 80, reps: 5 }, completed: true },
        ],
      },
    ],
  });
  const firstPush = () => [
    { type: 'folder', op: 'put', id: ids.folder, data: { name: 'Plan A' } },
    {
      type: 'routine',
      op: 'put',
      id: ids.routine,
      data: {
        name: 'Push',
        folderId: ids.folder,
        exercises: [{ exerciseId: bench, sets: [{ targetMetrics: { weight_kg: 80, reps: 5 } }] }],
      },
    },
    {
      type: 'workout',
      op: 'put',
      id: ids.workout,
      routineId: ids.routine,
      data: workoutData(hoursAgo(1)),
    },
  ];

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
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('nur angemeldet', async () => {
    expect((await call(null, 'GET', '/sync/pull')).statusCode).toBe(401);
    expect((await call(null, 'POST', '/sync/push', { changes: [] })).statusCode).toBe(401);
  });

  let afterFirst = 0;

  it('legt Ordner, Routine und abgeschlossenes Workout mit den IDs der App an', async () => {
    const results = await push('anna', firstPush());
    expect(results.map((result) => result.status)).toEqual(['ok', 'ok', 'ok']);
    const detail = (await call('anna', 'GET', `/workouts/${ids.workout}`)).json() as {
      routineId: string;
      records: unknown[];
    };
    expect(detail.routineId).toBe(ids.routine);
    // Abgeschlossen angekommen: Rekorde wie bei POST /workouts/:id/finish.
    expect(detail.records.length).toBeGreaterThan(0);

    const all = await pull('anna');
    expect(all.folders.map((folder) => folder.id)).toEqual([ids.folder]);
    expect(all.routines[0]).toMatchObject({ id: ids.routine, folderId: ids.folder });
    expect(all.workouts[0]?.exercises[0]?.sets).toHaveLength(2);
    expect(all.more).toBe(false);
    afterFirst = all.next;
    expect((await pull('anna', afterFirst)).workouts).toEqual([]);
  });

  it('doppelter Push legt nichts doppelt an', async () => {
    const results = await push('anna', firstPush());
    expect(results.map((result) => result.status)).toEqual(['ok', 'ok', 'ok']);
    expect(((await call('anna', 'GET', '/routines')).json() as unknown[]).length).toBe(1);
    expect(((await call('anna', 'GET', '/workouts')).json() as unknown[]).length).toBe(1);
    const again = await pull('anna', afterFirst);
    expect(again.routines).toHaveLength(1);
    expect(again.workouts[0]?.exercises[0]?.sets).toHaveLength(2);
  });

  it('fremde IDs: Ben überschreibt und löscht nichts von Anna', async () => {
    const results = await push('ben', [
      { type: 'workout', op: 'put', id: ids.workout, data: workoutData(hoursAgo(1)) },
      { type: 'routine', op: 'delete', id: ids.routine },
    ]);
    expect(results[0]).toMatchObject({ status: 'conflict' });
    expect(results[1]).toMatchObject({ status: 'deleted' });
    expect((await call('anna', 'GET', `/routines/${ids.routine}`)).statusCode).toBe(200);
    const bens = await pull('ben');
    expect([...bens.routines, ...bens.workouts, ...bens.folders, ...bens.deleted]).toEqual([]);
  });

  it('ungültige Inhalte werden mit Feldern abgelehnt', async () => {
    const [result] = await push('anna', [
      {
        type: 'workout',
        op: 'put',
        id: randomUUID(),
        data: { ...workoutData(hoursAgo(1)), exercises: [{ exerciseId: randomUUID(), sets: [] }] },
      },
    ]);
    expect(result?.status).toBe('invalid');
    expect(result?.fields?.[0]?.field).toBe('exercises.0.exerciseId');
    const malformed = await call('anna', 'POST', '/sync/push', {
      changes: [{ type: 'workout', op: 'put', id: 'keine-uuid', data: {} }],
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('nur ein laufendes Workout, auch über den Sync', async () => {
    const running = await call('anna', 'POST', '/workouts', {});
    expect(running.statusCode).toBe(201);
    const [result] = await push('anna', [
      { type: 'workout', op: 'put', id: randomUUID(), data: workoutData(null) },
    ]);
    expect(result).toMatchObject({ status: 'conflict', error: 'Es läuft schon ein Workout.' });
    const runningId = (running.json() as { id: string }).id;
    const [removed] = await push('anna', [{ type: 'workout', op: 'delete', id: runningId }]);
    expect(removed?.status).toBe('deleted');
  });

  it('Löschen gewinnt: Gerät A löscht, Gerät B ändert danach', async () => {
    const before = (await pull('anna')).next;
    const [deleted] = await push('anna', [{ type: 'routine', op: 'delete', id: ids.routine }]);
    expect(deleted?.status).toBe('deleted');
    const [late] = await push('anna', [
      {
        type: 'routine',
        op: 'put',
        id: ids.routine,
        data: { name: 'Push geändert', folderId: ids.folder, exercises: [] },
      },
    ]);
    expect(late?.status).toBe('deleted');
    expect((await call('anna', 'GET', `/routines/${ids.routine}`)).statusCode).toBe(404);
    const changes = await pull('anna', before);
    expect(changes.deleted).toContainEqual({ type: 'routine', id: ids.routine });
    expect(changes.routines).toEqual([]);
  });

  it('Beendet bleibt beendet: veralteter Stand ist ein Konflikt, der Rest läuft durch', async () => {
    const id = randomUUID();
    const folderId = randomUUID();
    const done = { ...workoutData(hoursAgo(1)) };
    await push('anna', [{ type: 'workout', op: 'put', id, data: done }]);
    const results = await push('anna', [
      { type: 'workout', op: 'put', id, data: { ...done, name: 'Alt', endedAt: null } },
      { type: 'folder', op: 'put', id: folderId, data: { name: 'Danach' } },
    ]);
    expect(results[0]).toMatchObject({
      status: 'conflict',
      error: 'Dieses Workout ist schon beendet.',
    });
    expect(results[1]?.status).toBe('ok');
    const server = (await call('anna', 'GET', `/workouts/${id}`)).json() as Record<string, unknown>;
    expect(server).toMatchObject({ name: 'Push', endedAt: done.endedAt });
    // Eine Korrektur mit Ende geht weiter.
    const [fixed] = await push('anna', [
      { type: 'workout', op: 'put', id, data: { ...done, name: 'Korrigiert' } },
    ]);
    expect(fixed?.status).toBe('ok');
    await push('anna', [
      { type: 'workout', op: 'delete', id },
      { type: 'folder', op: 'delete', id: folderId },
    ]);
  });

  it('Beenden und veralteter Push gleichzeitig: beendet, ohne Deadlock', async () => {
    // Wenige Runden: /sync/push erlaubt 30 Aufrufe je Minute.
    for (let round = 0; round < 6; round += 1) {
      const started = await call('anna', 'POST', '/workouts', { startedAt: hoursAgo(2) });
      expect(started.statusCode).toBe(201);
      const { id } = started.json() as { id: string };
      const stale = { ...workoutData(null), name: 'Alt' };
      await push('anna', [{ type: 'workout', op: 'put', id, data: stale }]);
      const [finished, [late]] = await Promise.all([
        call('anna', 'POST', `/workouts/${id}/finish`, {}),
        push('anna', [{ type: 'workout', op: 'put', id, data: stale }]),
      ]);
      expect(finished.statusCode).toBe(200);
      expect(['ok', 'conflict']).toContain(late?.status);
      const server = (await call('anna', 'GET', `/workouts/${id}`)).json() as { endedAt: unknown };
      expect(server.endedAt).not.toBeNull();
      await call('anna', 'DELETE', `/workouts/${id}`);
    }
  });

  it('blättert mit limit und next', async () => {
    const first = await pull('anna', 0, 1);
    expect(first.more).toBe(true);
    const rest = await pull('anna', first.next, 100);
    expect(rest.more).toBe(false);
    const seen = [first, rest].flatMap((page) => [
      ...page.folders.map((entry) => entry.id),
      ...page.routines.map((entry) => entry.id),
      ...page.workouts.map((entry) => entry.id),
      ...page.deleted.map((entry) => entry.id),
    ]);
    // Jede Einheit genau einmal, die Seiten überschneiden sich nicht.
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toContain(ids.folder);
    expect(seen).toContain(ids.workout);
  });

  it('NUL im Text: 400, im Sync invalid nur für diese Änderung', async () => {
    const nul = 'a\u0000b';
    const clean = workoutData(hoursAgo(1));
    const [before, broken, notes, after] = [1, 2, 3, 4].map(() => randomUUID());
    const results = await push('anna', [
      { type: 'folder', op: 'put', id: before, data: { name: 'Davor' } },
      { type: 'workout', op: 'put', id: broken, data: { ...clean, name: nul } },
      {
        type: 'workout',
        op: 'put',
        id: notes,
        data: { ...clean, exercises: [{ exerciseId: bench, notes: nul, sets: [] }] },
      },
      { type: 'folder', op: 'put', id: after, data: { name: 'Danach' } },
    ]);
    expect(results.map((result) => result.status)).toEqual(['ok', 'invalid', 'invalid', 'ok']);
    expect(results[1]?.fields?.[0]?.message).toContain('Zeichen');

    const put = await call('anna', 'PUT', `/workouts/${ids.workout}`, { ...clean, name: nul });
    expect(put.statusCode).toBe(400);
    expect((await call('anna', 'POST', '/routine-folders', { name: nul })).statusCode).toBe(400);
    expect((await call('anna', 'POST', '/routines', { name: nul })).statusCode).toBe(400);
  });
});
