import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { todayInBerlin } from '../../src/training/milestones.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

interface SetJson {
  setType?: string;
  metrics?: Record<string, number>;
  completed?: boolean;
}
interface RecordJson {
  type: string;
  value: number;
}
interface Json {
  id?: string;
  error?: string;
  activeWorkoutId?: string;
  endedAt?: string | null;
  workout?: Json | null;
  exercises?: { name?: string; sets?: SetJson[]; previousSets?: SetJson[] }[];
  records?: RecordJson[];
  newRecords?: RecordJson[];
  newMilestones?: { key: string }[];
  fields?: { field: string }[];
  days?: { date: string; workouts: number }[];
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const byType = (records: RecordJson[] | undefined) =>
  Object.fromEntries((records ?? []).map((record) => [record.type, record.value]));

describe.skipIf(!hasDatabase)('Workouts-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  const cookies = { anna: '', ben: '' };

  const call = (
    who: keyof typeof cookies,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });

  const content = (startedAt: string, sets: SetJson[], endedAt: string | null = null) => ({
    name: 'Oberkörper Push',
    startedAt,
    endedAt,
    exercises: [{ exerciseId: bench, sets }],
  });
  const set = (weight_kg: number, reps: number, setType = 'normal') => ({
    setType,
    metrics: { weight_kg, reps },
    completed: true,
  });

  /** Aktuelle (nicht abgelöste) Rekorde von Anna aus der Datenbank. */
  const currentRecords = async () => {
    const { rows } = await t.admin.query<{ type: string; value: string }>(
      `SELECT type, value FROM personal_record
       WHERE superseded_at IS NULL AND deleted_at IS NULL
         AND user_id = (SELECT id FROM "user" WHERE email = 'anna@example.org')`,
    );
    return Object.fromEntries(rows.map((row) => [row.type, Number(row.value)]));
  };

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
    // Eigene Meilensteine statt des Grundstocks aus Migration 0032.
    await t.admin.query('DELETE FROM milestone_definition');
    await t.admin.query(
      `INSERT INTO milestone_definition (key, name, rule) VALUES
         ('erstes-workout', 'Erstes Workout', '{"metric":"workout_count","threshold":1}'),
         ('bank-85', 'Bankdrücken 85 kg', $1::jsonb),
         ('kaputt', 'Kaputte Regel', '{"metric":"gibt_es_nicht","threshold":1}')`,
      [JSON.stringify({ metric: 'exercise_max_weight', exerciseId: bench, threshold: 85 })],
    );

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

  it('ohne Anmeldung 401', async () => {
    expect((await app.inject({ method: 'GET', url: '/workouts' })).statusCode).toBe(401);
  });

  let first: string;
  const firstStart = hoursAgo(3);

  it('startet aus einer Routine, Zielwerte werden zu Vorschlägen', async () => {
    const routine = await call('anna', 'POST', '/routines', {
      name: 'Oberkörper Push',
      exercises: [{ exerciseId: bench, sets: [{ targetMetrics: { weight_kg: 80, reps: 5 } }] }],
    });
    const response = await call('anna', 'POST', '/workouts', {
      routineId: (routine.json() as Json).id,
      startedAt: firstStart,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json() as Json;
    expect(body.exercises?.[0]?.sets).toEqual([
      expect.objectContaining({ metrics: { weight_kg: 80, reps: 5 }, completed: false }),
    ]);
    first = body.id ?? '';
  });

  it('nur ein laufendes Workout', async () => {
    const second = await call('anna', 'POST', '/workouts', {});
    expect(second.statusCode).toBe(409);
    expect((second.json() as Json).activeWorkoutId).toBe(first);
    const active = (await call('anna', 'GET', '/workouts/active')).json() as Json;
    expect(active.workout?.id).toBe(first);
  });

  it('abgehakte Sätze brauchen alle Pflichtwerte, offene nicht', async () => {
    const missing = await call('anna', 'PUT', `/workouts/${first}`, {
      ...content(firstStart, [{ metrics: { weight_kg: 80 }, completed: true }]),
    });
    expect(missing.statusCode).toBe(400);
    expect((missing.json() as Json).fields?.[0]?.field).toBe('exercises.0.sets.0.metrics.reps');
    const open = await call('anna', 'PUT', `/workouts/${first}`, {
      ...content(firstStart, [{ metrics: { weight_kg: 80 }, completed: false }]),
    });
    expect(open.statusCode).toBe(200);
  });

  it('ohne abgehakten Satz lässt sich nicht abschließen', async () => {
    const response = await call('anna', 'POST', `/workouts/${first}/finish`, {});
    expect(response.statusCode).toBe(409);
  });

  it('Abschließen liefert Rekorde (ohne Aufwärmsatz) und Meilensteine', async () => {
    const saved = await call(
      'anna',
      'PUT',
      `/workouts/${first}`,
      content(firstStart, [set(100, 3, 'warmup'), set(80, 5), set(80, 5)]),
    );
    expect(saved.statusCode).toBe(200);
    const response = await call('anna', 'POST', `/workouts/${first}/finish`, {});
    expect(response.statusCode).toBe(200);
    const body = response.json() as Json;
    expect(byType(body.newRecords)).toEqual({
      heaviest_weight: 80,
      best_e1rm: 93.3,
      most_reps: 5,
      best_set_volume: 400,
      best_workout_volume: 800,
    });
    expect(body.newMilestones?.map((entry) => entry.key)).toEqual(['erstes-workout']);
    expect(body.workout?.endedAt).not.toBeNull();

    const again = (await call('anna', 'POST', `/workouts/${first}/finish`, {})).json() as Json;
    expect(again.newRecords).toEqual([]);
    expect(again.newMilestones).toEqual([]);
  });

  let second: string;
  const secondStart = hoursAgo(1);

  it('zweites Workout: Werte vom letzten Mal, neuer Rekord, Meilenstein über Übungsgewicht', async () => {
    const started = await call('anna', 'POST', '/workouts', { startedAt: secondStart });
    expect(started.statusCode).toBe(201);
    second = (started.json() as Json).id ?? '';
    const saved = await call(
      'anna',
      'PUT',
      `/workouts/${second}`,
      content(secondStart, [set(85, 5)]),
    );
    const detail = saved.json() as Json;
    expect(detail.exercises?.[0]?.previousSets?.map((entry) => entry.metrics)).toEqual([
      { weight_kg: 100, reps: 3 },
      { weight_kg: 80, reps: 5 },
      { weight_kg: 80, reps: 5 },
    ]);
    const finished = (await call('anna', 'POST', `/workouts/${second}/finish`, {})).json() as Json;
    expect(byType(finished.newRecords)).toMatchObject({ heaviest_weight: 85, best_e1rm: 99.2 });
    expect(finished.newRecords?.map((entry) => entry.type)).not.toContain('best_workout_volume');
    expect(finished.newMilestones?.map((entry) => entry.key)).toEqual(['bank-85']);
    // Die Rekorde des ersten Workouts bleiben dort sichtbar, auch abgelöst.
    const old = (await call('anna', 'GET', `/workouts/${first}`)).json() as Json;
    expect(byType(old.records)['heaviest_weight']).toBe(80);
  });

  it('Werte vom letzten Mal für eine neu hinzugefügte Übung (#141)', async () => {
    const started = await call('anna', 'POST', '/workouts', {});
    expect(started.statusCode).toBe(201);
    const third = (started.json() as Json).id ?? '';
    const url = (exerciseId: string) => `/workouts/${third}/previous-sets?exerciseId=${exerciseId}`;
    const previous = await call('anna', 'GET', url(bench));
    expect(previous.statusCode).toBe(200);
    expect(previous.json()).toEqual({
      exerciseId: bench,
      sets: [{ setType: 'normal', metrics: { weight_kg: 85, reps: 5 } }],
    });
    // Übung ohne Verlauf: keine Sätze, kein Fehler.
    const unknown = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    expect((await call('anna', 'GET', url(unknown))).json()).toEqual({
      exerciseId: unknown,
      sets: [],
    });
    expect((await call('anna', 'GET', url('keine-uuid'))).statusCode).toBe(400);
    expect((await call('anna', 'DELETE', `/workouts/${third}`)).statusCode).toBe(204);
  });

  it('Verlauf und Kalender', async () => {
    const list = (await call('anna', 'GET', '/workouts')).json() as {
      id: string;
      routineId: string | null;
      volumeKg: number;
      completedSets: number;
      recordCount: number;
    }[];
    expect(list.map((entry) => entry.id)).toEqual([second, first]);
    expect(list[1]).toMatchObject({ volumeKg: 800, completedSets: 2, recordCount: 5 });
    expect(list[1]?.routineId).toEqual(expect.any(String));
    expect(list[0]?.routineId).toBeNull();
    const paged = (await call('anna', 'GET', `/workouts?before=${secondStart}`)).json() as Json[];
    expect(paged.map((entry) => entry.id)).toEqual([first]);

    const month = todayInBerlin(new Date(firstStart)).slice(0, 7);
    const days = (await call('anna', 'GET', `/workouts/calendar?month=${month}`)).json() as Json;
    expect(days.days?.reduce((sum, day) => sum + day.workouts, 0)).toBeGreaterThanOrEqual(1);
    expect((await call('anna', 'GET', '/workouts/calendar?month=2026-13')).statusCode).toBe(400);
  });

  it('Löschen und Bearbeiten berechnen die Rekorde neu', async () => {
    expect((await currentRecords())['heaviest_weight']).toBe(85);
    expect((await call('anna', 'DELETE', `/workouts/${second}`)).statusCode).toBe(204);
    expect((await currentRecords())['heaviest_weight']).toBe(80);
    const edited = await call(
      'anna',
      'PUT',
      `/workouts/${first}`,
      content(firstStart, [set(82.5, 5)], new Date().toISOString()),
    );
    expect(edited.statusCode).toBe(200);
    expect(await currentRecords()).toMatchObject({
      heaviest_weight: 82.5,
      best_workout_volume: 412.5,
    });
  });

  describe('Beendet bleibt beendet', () => {
    const startedAt = hoursAgo(3);
    const endedAt = hoursAgo(2);
    const start = async () => {
      const response = await call('anna', 'POST', '/workouts', { startedAt });
      expect(response.statusCode).toBe(201);
      const id = (response.json() as Json).id ?? '';
      await call('anna', 'PUT', `/workouts/${id}`, content(startedAt, [set(20, 5)]));
      return id;
    };
    const read = async (id: string) =>
      (await call('anna', 'GET', `/workouts/${id}`)).json() as Json;
    const remove = (id: string) => call('anna', 'DELETE', `/workouts/${id}`);

    it('veraltetes Speichern bekommt 409 und ändert nichts', async () => {
      const id = await start();
      await call('anna', 'POST', `/workouts/${id}/finish`, { endedAt });
      const stale = await call('anna', 'PUT', `/workouts/${id}`, content(startedAt, [set(99, 9)]));
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toEqual({ error: 'Dieses Workout ist schon beendet.' });
      const after = await read(id);
      expect(after.endedAt).toBe(endedAt);
      expect(after.exercises?.[0]?.sets?.[0]?.metrics).toEqual({ weight_kg: 20, reps: 5 });
      await remove(id);
    });

    it('Korrektur von Sätzen und Dauer geht weiter', async () => {
      const id = await start();
      await call('anna', 'POST', `/workouts/${id}/finish`, { endedAt });
      const later = hoursAgo(1);
      const fixed = await call(
        'anna',
        'PUT',
        `/workouts/${id}`,
        content(startedAt, [set(22.5, 5)], later),
      );
      expect(fixed.statusCode).toBe(200);
      const after = await read(id);
      expect(after.endedAt).toBe(later);
      expect(after.exercises?.[0]?.sets?.[0]?.metrics).toEqual({ weight_kg: 22.5, reps: 5 });
      await remove(id);
    });

    it('fremde und gelöschte Workouts bleiben 404, nicht 409', async () => {
      const id = await start();
      await call('anna', 'POST', `/workouts/${id}/finish`, { endedAt });
      const foreign = await call('ben', 'PUT', `/workouts/${id}`, content(startedAt, []));
      expect(foreign.statusCode).toBe(404);
      await remove(id);
      const gone = await call('anna', 'PUT', `/workouts/${id}`, content(startedAt, []));
      expect(gone.statusCode).toBe(404);
    });

    it.each([
      ['Speichern mit Ende', 'PUT'],
      ['Abschließen', 'POST'],
    ] as const)('gleichzeitig %s und veraltet: am Ende beendet', async (_name, method) => {
      for (let round = 0; round < 15; round += 1) {
        const id = await start();
        const finish = () =>
          method === 'PUT'
            ? call('anna', 'PUT', `/workouts/${id}`, content(startedAt, [set(20, 5)], endedAt))
            : call('anna', 'POST', `/workouts/${id}/finish`, { endedAt });
        const stale = () =>
          call('anna', 'PUT', `/workouts/${id}`, content(startedAt, [set(20, 5)]));
        // Abwechselnd, damit beide Reihenfolgen vorkommen.
        const [first_, second_] = round % 2 === 0 ? [finish, stale] : [stale, finish];
        const responses = await Promise.all([first_(), second_()]);
        const [finished, late] = round % 2 === 0 ? responses : [responses[1], responses[0]];
        expect(finished.statusCode).toBe(200);
        expect([200, 409]).toContain(late.statusCode);
        expect((await read(id)).endedAt).toBe(endedAt);
        await remove(id);
      }
    });

    it('gleichzeitig Löschen und Speichern: kein Fehler 500', async () => {
      for (let round = 0; round < 15; round += 1) {
        const id = await start();
        const [deleted, saved] = await Promise.all([
          remove(id),
          call('anna', 'PUT', `/workouts/${id}`, content(startedAt, [set(20, 5)])),
        ]);
        expect(deleted.statusCode).toBe(204);
        expect([200, 404]).toContain(saved.statusCode);
      }
    });
  });

  it('eigene ID macht den Start idempotent', async () => {
    const id = '0193a0a0-0000-7000-8000-000000000001';
    const one = await call('anna', 'POST', '/workouts', { id });
    const two = await call('anna', 'POST', '/workouts', { id });
    expect([one.statusCode, two.statusCode]).toEqual([201, 200]);
    expect((two.json() as Json).id).toBe(id);
    expect((await call('anna', 'DELETE', `/workouts/${id}`)).statusCode).toBe(204);
  });

  it('Ben sieht und ändert nichts von Anna (IDOR)', async () => {
    expect((await call('ben', 'GET', '/workouts')).json()).toEqual([]);
    expect(((await call('ben', 'GET', '/workouts/active')).json() as Json).workout).toBeNull();
    for (const [method, url, body] of [
      ['GET', `/workouts/${first}`, undefined],
      ['GET', `/workouts/${first}/previous-sets?exerciseId=${bench}`, undefined],
      ['PUT', `/workouts/${first}`, content(firstStart, [set(1, 1)])],
      ['POST', `/workouts/${first}/finish`, {}],
      ['DELETE', `/workouts/${first}`, undefined],
    ] as const) {
      expect((await call('ben', method, url, body)).statusCode, `${method} ${url}`).toBe(404);
    }
    // Annas ID als eigene ID vorgeben überschreibt nichts.
    const taken = await call('ben', 'POST', '/workouts', { id: first });
    expect(taken.statusCode).toBe(409);
    const month = todayInBerlin(new Date(firstStart)).slice(0, 7);
    expect(
      ((await call('ben', 'GET', `/workouts/calendar?month=${month}`)).json() as Json).days,
    ).toEqual([]);
  });
});
