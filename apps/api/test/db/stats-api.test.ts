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

interface Overview {
  workouts: number;
  completedSets: number;
  volumeKg: number;
  durationSeconds: number;
  streakWeeks: number;
  weeks: { weekStart: string; workouts: number }[];
  muscles: { muscleId: number; sets: number }[];
}
interface MonthStats {
  totals: { workouts: number; durationSeconds: number; volumeKg: number; completedSets: number };
  previous: { workouts: number; durationSeconds: number; volumeKg: number; completedSets: number };
  muscleGroups: { groupId: number; name: string; sets: number }[];
  muscles: { muscleId: number; groupId: number; sets: number }[];
}
interface ExerciseStats {
  records: { type: string; value: number }[];
  series: { heaviestWeightKg: number; bestE1rmKg: number; maxReps: number; volumeKg: number }[];
  sessions: { sets: unknown[] }[];
}
interface Milestone {
  key: string;
  achievedAt: string | null;
  current: number;
  ratio: number;
}

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

describe.skipIf(!hasDatabase)('Statistik-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  const cookies = { anna: '', ben: '', carla: '' };

  const call = (
    who: keyof typeof cookies,
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });

  /** Legt ein abgeschlossenes Workout mit einer Stunde Dauer an. */
  const logWorkout = async (
    start: Date,
    sets: [number, number, string?][],
    who: keyof typeof cookies = 'anna',
  ) => {
    const startedAt = start.toISOString();
    const started = await call(who, 'POST', '/workouts', { startedAt });
    const id = (started.json() as { id: string }).id;
    const saved = await call(who, 'PUT', `/workouts/${id}`, {
      name: 'Push',
      startedAt,
      exercises: [
        {
          exerciseId: bench,
          sets: sets.map(([weight_kg, reps, setType = 'normal']) => ({
            setType,
            metrics: { weight_kg, reps },
            completed: true,
          })),
        },
      ],
    });
    expect(saved.statusCode).toBe(200);
    const finished = await call(who, 'POST', `/workouts/${id}/finish`, {
      endedAt: new Date(start.getTime() + 3_600_000).toISOString(),
    });
    expect(finished.statusCode).toBe(200);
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
      `INSERT INTO milestone_definition (key, name, rule, active) VALUES
         ('zehn-workouts', '10 Workouts', '{"metric":"workout_count","threshold":10}', true),
         ('bank-85', 'Bankdrücken 85 kg', $1::jsonb, true),
         ('aus', 'Abgeschaltet', '{"metric":"workout_count","threshold":1}', false),
         ('kaputt', 'Kaputte Regel', '{"metric":"gibt_es_nicht","threshold":1}', true)`,
      [JSON.stringify({ metric: 'exercise_max_weight', exerciseId: bench, threshold: 85 })],
    );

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
    cookies.carla = (await signUpAndIn(app, mailer, 'carla@example.org')).cookie;

    await logWorkout(daysAgo(60), [
      [40, 10, 'warmup'],
      [80, 5],
      [80, 5],
    ]);
    await logWorkout(daysAgo(2), [
      [85, 5],
      [85, 3],
    ]);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('ohne Anmeldung 401', async () => {
    expect((await app.inject({ method: 'GET', url: '/stats/overview' })).statusCode).toBe(401);
  });

  it('Übersicht: Summen ohne Aufwärmsätze, Wochen, Muskeln', async () => {
    const all = (await call('anna', 'GET', '/stats/overview?range=3m')).json() as Overview;
    expect(all).toMatchObject({
      workouts: 2,
      completedSets: 4,
      volumeKg: 1480,
      durationSeconds: 7200,
    });
    expect(all.weeks).toHaveLength(2);
    expect(all.muscles.map(({ muscleId, sets }) => [muscleId, sets])).toEqual([
      [4, 4],
      [5, 2],
    ]);
    const month = (await call('anna', 'GET', '/stats/overview?range=1m')).json() as Overview;
    expect(month).toMatchObject({ workouts: 1, completedSets: 2, volumeKg: 680 });
    expect((await call('anna', 'GET', '/stats/overview?range=5j')).statusCode).toBe(400);
  });

  it('Monatsüberblick: Berliner Monatsgrenzen, Vormonat, Muskelgruppen (#144)', async () => {
    // 23:30 Uhr am 31. März (Sommerzeit, UTC+2) zählt zum März, 00:30 Uhr am 1. April zum April.
    await logWorkout(new Date('2025-03-31T21:30:00Z'), [[60, 10]], 'carla');
    await logWorkout(
      new Date('2025-03-31T22:30:00Z'),
      [
        [70, 8],
        [40, 10, 'warmup'],
      ],
      'carla',
    );
    await logWorkout(
      new Date('2025-04-10T08:00:00Z'),
      [
        [75, 6],
        [75, 6],
      ],
      'carla',
    );
    const april = (await call('carla', 'GET', '/stats/month?month=2025-04')).json() as MonthStats;
    expect(april.totals).toEqual({
      workouts: 2,
      durationSeconds: 7200,
      volumeKg: 1460,
      completedSets: 3,
    });
    expect(april.previous).toEqual({
      workouts: 1,
      durationSeconds: 3600,
      volumeKg: 600,
      completedSets: 1,
    });
    // Bankdrücken: Brust primär (1 je Satz), Trizeps sekundär (0,5 je Satz).
    expect(april.muscleGroups.map(({ name, sets }) => [name, sets])).toEqual([
      ['Brust', 3],
      ['Rücken', 0],
      ['Schultern', 0],
      ['Arme', 1.5],
      ['Bauch', 0],
      ['Beine', 0],
      ['Gesäß', 0],
    ]);
    expect(april.muscles.map(({ muscleId, groupId, sets }) => [muscleId, groupId, sets])).toEqual([
      [4, 1, 3],
      [5, 4, 1.5],
    ]);
    // Anna sieht Carlas Monat nicht.
    const fremd = (await call('anna', 'GET', '/stats/month?month=2025-04')).json() as MonthStats;
    expect(fremd.totals.workouts).toBe(0);
    expect((await call('carla', 'GET', '/stats/month?month=2025-13')).statusCode).toBe(400);
    expect((await call('carla', 'GET', '/stats/month')).statusCode).toBe(400);
  });

  it('Übung: Bestwerte, Verlauf im Zeitraum, letzte Einheiten', async () => {
    const stats = (
      await call('anna', 'GET', `/stats/exercises/${bench}?range=1y`)
    ).json() as ExerciseStats;
    expect(stats.series).toEqual([
      expect.objectContaining({
        heaviestWeightKg: 80,
        bestE1rmKg: 93.3,
        maxReps: 5,
        volumeKg: 800,
      }),
      expect.objectContaining({
        heaviestWeightKg: 85,
        bestE1rmKg: 99.2,
        maxReps: 5,
        volumeKg: 680,
      }),
    ]);
    expect(
      Object.fromEntries(stats.records.map((record) => [record.type, record.value])),
    ).toMatchObject({
      heaviest_weight: 85,
      best_workout_volume: 800,
    });
    // Neueste zuerst, der Aufwärmsatz steht in den Einheiten mit drin.
    expect(stats.sessions.map((session) => session.sets.length)).toEqual([2, 3]);
    const recent = (
      await call('anna', 'GET', `/stats/exercises/${bench}?range=1m`)
    ).json() as ExerciseStats;
    expect(recent.series).toHaveLength(1);
  });

  it('Meilensteine: offene mit Fortschritt zuerst, abgeschaltete und kaputte fehlen', async () => {
    const list = (await call('anna', 'GET', '/milestones')).json() as Milestone[];
    expect(list.map((entry) => entry.key)).toEqual(['zehn-workouts', 'bank-85']);
    expect(list[0]).toMatchObject({ current: 2, ratio: 0.2, achievedAt: null });
    expect(list[1]?.achievedAt).not.toBeNull();
  });

  it('Ben sieht nichts von Anna', async () => {
    const overview = (await call('ben', 'GET', '/stats/overview?range=all')).json() as Overview;
    expect(overview).toMatchObject({ workouts: 0, completedSets: 0, volumeKg: 0, muscles: [] });
    const stats = (await call('ben', 'GET', `/stats/exercises/${bench}`)).json() as ExerciseStats;
    expect(stats).toMatchObject({ records: [], series: [], sessions: [] });
    const milestones = (await call('ben', 'GET', '/milestones')).json() as Milestone[];
    expect(milestones.every((entry) => entry.achievedAt === null && entry.current === 0)).toBe(
      true,
    );
  });

  it('unbekannte Übung 404', async () => {
    const response = await call(
      'anna',
      'GET',
      '/stats/exercises/0193a0a0-0000-7000-8000-00000000abcd',
    );
    expect(response.statusCode).toBe(404);
  });
});
