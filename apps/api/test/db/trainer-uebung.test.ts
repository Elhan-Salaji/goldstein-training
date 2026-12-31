/**
 * Eigene Übung des Trainers in einer zugewiesenen Routine (#284). Der Kunde darf
 * sie verwenden, solange sie in eigenen Routinen oder Workouts steckt, auch nach
 * Ende der Betreuung. In seiner Übungsliste steht sie nicht, ändern kann er sie
 * nicht. Fremde kommen auch über die ID nicht heran.
 */
import { TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

interface Json {
  id: string;
  error?: string;
  fields?: { field: string; message: string }[];
  exercises: { exerciseId: string; name: string; exerciseType: string }[];
  newRecords?: unknown[];
  items?: { id: string }[];
  records: { type: string }[];
  results: { status: string }[];
}

const WHO = ['kunde', 'trainer', 'fremd', 'anderer', 'kunde2', 'trainer2'] as const;
type Who = (typeof WHO)[number];

describe.skipIf(!hasDatabase)('Eigene Übung des Trainers beim Kunden', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let exercise: string;
  let routineId: string;
  let firstWorkout: string;
  let linkId: string;
  const mailer = new MemoryMailer();
  const cookies = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;

  const call = (
    who: Who,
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
  const content = () => [
    { exerciseId: exercise, sets: [{ metrics: { weight_kg: 60, reps: 8 }, completed: true }] },
  ];
  const routine = () => ({
    name: 'Plan',
    exercises: [{ exerciseId: exercise, sets: [{ targetMetrics: { weight_kg: 60, reps: 8 } }] }],
  });
  const startFromRoutine = (who: Who) =>
    call(who, 'POST', '/workouts', {
      routineId,
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
    });
  const save = (who: Who, id: string) =>
    call(who, 'PUT', `/workouts/${id}`, {
      name: 'Plan',
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      endedAt: new Date(Date.now() - 1_800_000).toISOString(),
      exercises: content(),
    });

  const emptyWorkout = () => ({
    changes: [
      {
        type: 'workout',
        id: randomUUID(),
        op: 'put',
        data: { name: 'w', startedAt: new Date().toISOString(), exercises: [] },
      },
    ],
  });

  const link = async (client: Who, trainer: Who): Promise<string> => {
    const asked = await call(client, 'POST', '/trainer-links', {
      trainerEmail: `${trainer}@example.org`,
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    const id = asked.json<Json>().id;
    const accepted = await call(trainer, 'POST', `/trainer-links/${id}/accept`, {});
    expect(accepted.statusCode).toBe(200);
    return id;
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    for (const who of WHO) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
      if (who.startsWith('trainer')) {
        await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer')`, [
          session.id,
        ]);
        await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [
          session.id,
        ]);
      }
    }
    linkId = await link('kunde', 'trainer');
    await link('kunde2', 'trainer2');

    const created = await call('trainer', 'POST', '/exercises', {
      translations: { de: { name: 'Trainerzug' } },
      exerciseType: 'weight_reps',
      categoryId: null,
      primaryMuscles: [],
      secondaryMuscles: [],
      equipment: [],
    });
    expect(created.statusCode).toBe(201);
    exercise = created.json<Json>().id;
    const assigned = await call(
      'trainer',
      'POST',
      `/trainer/clients/${ids.kunde}/routines`,
      routine(),
    );
    expect(assigned.statusCode).toBe(201);
    routineId = assigned.json<Json>().id;
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('der Kunde startet ein Workout aus der Routine und sieht Name und Typ', async () => {
    const started = await startFromRoutine('kunde');
    expect(started.statusCode).toBe(201);
    const workout = started.json<Json>();
    firstWorkout = workout.id;
    expect(workout.exercises).toMatchObject([
      { exerciseId: exercise, name: 'Trainerzug', exerciseType: 'weight_reps' },
    ]);
  });

  it('er speichert und schließt es ab, der Rekord entsteht', async () => {
    expect((await save('kunde', firstWorkout)).statusCode).toBe(200);
    const finished = await call('kunde', 'POST', `/workouts/${firstWorkout}/finish`, {});
    expect(finished.statusCode).toBe(200);
    const stats = await call('kunde', 'GET', `/stats/exercises/${exercise}`);
    expect(stats.statusCode).toBe(200);
    expect(stats.json<Json>().records.length).toBeGreaterThan(0);
  });

  it('er ändert die zugewiesene Routine und synchronisiert offline', async () => {
    const changed = await call('kunde', 'PUT', `/routines/${routineId}`, {
      ...routine(),
      folderId: null,
    });
    expect(changed.statusCode).toBe(200);
    const id = randomUUID();
    const pushed = await call('kunde', 'POST', '/sync/push', {
      changes: [
        {
          type: 'workout',
          id,
          op: 'put',
          routineId,
          data: {
            name: 'Offline',
            notes: '',
            startedAt: new Date(Date.now() - 7_200_000).toISOString(),
            endedAt: new Date(Date.now() - 6_000_000).toISOString(),
            exercises: content(),
          },
        },
      ],
    });
    expect(pushed.statusCode).toBe(200);
    expect(pushed.json<Json>().results).toMatchObject([{ status: 'ok' }]);
  });

  it('er kopiert die zugewiesene Routine', async () => {
    const copied = await call('kunde', 'POST', `/routines/${routineId}/copy`, {});
    expect(copied.statusCode).toBe(201);
    expect(copied.json<Json>().exercises).toMatchObject([{ name: 'Trainerzug' }]);
  });

  it('die Übung steht nicht in seiner Liste, ändern kann er sie nicht', async () => {
    const list = await call('kunde', 'GET', '/exercises');
    expect(list.body).not.toContain(exercise);
    expect((await call('kunde', 'GET', `/exercises/${exercise}`)).statusCode).toBe(404);
    const patched = await call('kunde', 'PATCH', `/exercises/${exercise}`, {
      translations: { de: { name: 'Meins' } },
    });
    expect(patched.statusCode).toBe(404);
  });

  it.each(['fremd', 'kunde2'] as const)('%s kommt über die ID nicht an die Übung', async (who) => {
    const started = await call(who, 'POST', '/workouts', {
      startedAt: new Date().toISOString(),
    });
    const id = started.json<Json>().id;
    const saved = await save(who, id);
    expect(saved.statusCode).toBe(400);
    expect(saved.json<Json>().fields?.[0]?.message).toBe('Übung nicht gefunden.');
    expect((await call(who, 'POST', '/routines', routine())).statusCode).toBe(400);
    expect((await call(who, 'GET', `/stats/exercises/${exercise}`)).statusCode).toBe(404);
    expect((await startFromRoutine(who)).statusCode).toBeLessThan(500);
    await call(who, 'DELETE', `/workouts/${id}`);
  });

  it('auch die Datenbank selbst lehnt die fremde Übung ab', async () => {
    const workout = (
      await t.admin.query<{ id: string }>(
        `INSERT INTO workout (user_id, name, started_at) VALUES ($1, 'w', now()) RETURNING id`,
        [ids.fremd],
      )
    ).rows[0]?.id;
    const client = await t.api.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [ids.fremd]);
      await expect(
        client.query(
          `INSERT INTO workout_exercise (user_id, workout_id, exercise_id, position)
           VALUES ($1, $2, $3, 0)`,
          [ids.fremd, workout, exercise],
        ),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    await t.admin.query('DELETE FROM workout WHERE id = $1', [workout]);
  });

  it('der Trainer sieht Workout und Routine des Kunden wie bisher', async () => {
    const seen = await call(
      'trainer',
      'GET',
      `/trainer/clients/${ids.kunde}/workouts/${firstWorkout}`,
    );
    expect(seen.statusCode).toBe(200);
    expect(seen.body).toContain('Trainerzug');
  });

  it('der Trainer ändert die Kundenroutine mit seiner Übung', async () => {
    const changed = await call(
      'trainer',
      'PUT',
      `/trainer/clients/${ids.kunde}/routines/${routineId}`,
      routine(),
    );
    expect(changed.statusCode).toBe(200);
    expect(changed.json<Json>().exercises).toMatchObject([{ name: 'Trainerzug' }]);
  });

  it('nach Ende der Betreuung bleiben Verlauf und Routine nutzbar', async () => {
    const ended = await call('kunde', 'POST', `/trainer-links/${linkId}/end`, {});
    expect(ended.statusCode).toBeLessThan(300);
    const old = await call('kunde', 'GET', `/workouts/${firstWorkout}`);
    expect(old.json<Json>().exercises).toMatchObject([{ name: 'Trainerzug' }]);
    expect((await save('kunde', firstWorkout)).statusCode).toBe(200);
    const again = await startFromRoutine('kunde');
    expect(again.statusCode).toBe(201);
    expect((await save('kunde', again.json<Json>().id)).statusCode).toBe(200);
    await call('kunde', 'DELETE', `/workouts/${again.json<Json>().id}`);
  });

  it('löscht der Trainer die Übung, kann der Kunde sein Workout weiter speichern', async () => {
    const removed = await call('trainer', 'DELETE', `/exercises/${exercise}`);
    expect(removed.statusCode).toBeLessThan(300);
    expect((await save('kunde', firstWorkout)).statusCode).toBe(200);
    expect((await startFromRoutine('kunde')).statusCode).toBeLessThan(500);
  });

  it('lehnt eine RLS-Regel ab, ist die Antwort fachlich und kein 500', async () => {
    await t.admin.query(
      'CREATE POLICY probe ON workout AS RESTRICTIVE FOR INSERT TO api WITH CHECK (false)',
    );
    try {
      const direct = await call('anderer', 'POST', '/workouts', {});
      expect(direct.statusCode).toBe(403);
      expect(direct.json()).toEqual({ error: 'Dafür fehlt dir die Berechtigung.' });
      const pushed = await call('anderer', 'POST', '/sync/push', emptyWorkout());
      expect(pushed.statusCode).toBe(200);
      expect(pushed.json<Json>().results).toMatchObject([{ status: 'invalid' }]);
    } finally {
      await t.admin.query('DROP POLICY probe ON workout');
    }
  });

  it('fehlt ein GRANT, bleibt es ein 500', async () => {
    await t.admin.query('REVOKE INSERT ON workout FROM api');
    try {
      expect((await call('anderer', 'POST', '/workouts', {})).statusCode).toBe(500);
      expect((await call('anderer', 'POST', '/sync/push', emptyWorkout())).statusCode).toBe(500);
    } finally {
      await t.admin.query('GRANT INSERT ON workout TO api');
    }
  });

  it('der Trainer setzt auch direkt in der Datenbank keine fremde Übung ein', async () => {
    const foreign = await t.admin.query<{ id: string }>(
      `INSERT INTO exercise (owner_id, source, exercise_type) VALUES ($1, 'user', 'weight_reps') RETURNING id`,
      [ids.fremd],
    );
    linkId = await link('kunde', 'trainer');
    const client = await t.api.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [ids.trainer]);
      await expect(
        client.query(
          `INSERT INTO routine_exercise (user_id, routine_id, exercise_id, position)
           VALUES ($1, $2, $3, 9)`,
          [ids.kunde, routineId, foreign.rows[0]?.id],
        ),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('der Trainer kann eine eigene Übung des Kunden aus der Routine entfernen', async () => {
    const own = await call('kunde', 'POST', '/exercises', {
      translations: { de: { name: 'Kundenübung' } },
      exerciseType: 'weight_reps',
    });
    const changed = await call('kunde', 'PUT', `/routines/${routineId}`, {
      name: 'Plan',
      exercises: [{ exerciseId: own.json<Json>().id }],
    });
    expect(changed.statusCode).toBe(200);
    const replaced = await call(
      'trainer',
      'PUT',
      `/trainer/clients/${ids.kunde}/routines/${routineId}`,
      { name: 'Neu', exercises: [] },
    );
    expect(replaced.statusCode, replaced.body).toBe(200);
  });

  const useFromRoutine = async (exerciseId: string, metrics: Record<string, number>) => {
    const startedAt = new Date(Date.now() - 3_600_000).toISOString();
    // Frühere Fälle lassen ein Workout laufen.
    await t.admin.query(
      'UPDATE workout SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL',
      [ids.kunde],
    );
    const started = await call('kunde', 'POST', '/workouts', { routineId, startedAt });
    expect(started.statusCode, started.body).toBe(201);
    const { id } = started.json<Json>();
    const saved = await call('kunde', 'PUT', `/workouts/${id}`, {
      name: 'Plan',
      startedAt,
      exercises: [{ exerciseId, sets: [{ metrics, completed: true }] }],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const finished = await call('kunde', 'POST', `/workouts/${id}/finish`, {});
    expect(finished.statusCode, finished.body).toBe(200);
    return started.json<Json>();
  };

  it('Dauer-Übung des Trainers: die Werte richten sich nach ihrem Typ', async () => {
    const created = await call('trainer', 'POST', '/exercises', {
      translations: { de: { name: 'Trainerhalt' } },
      exerciseType: 'duration',
    });
    const hold = created.json<Json>().id;
    const changed = await call(
      'trainer',
      'PUT',
      `/trainer/clients/${ids.kunde}/routines/${routineId}`,
      { name: 'Halten', exercises: [{ exerciseId: hold }] },
    );
    expect(changed.statusCode, changed.body).toBe(200);
    const workout = await useFromRoutine(hold, { duration_s: 45 });
    expect(workout.exercises).toMatchObject([{ name: 'Trainerhalt', exerciseType: 'duration' }]);
    const stats = await call('kunde', 'GET', `/stats/exercises/${hold}`);
    expect(stats.json()).toMatchObject({ exerciseType: 'duration', sessions: [expect.anything()] });
    const wrong = await call('kunde', 'PUT', `/workouts/${workout.id}`, {
      name: 'Plan',
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      exercises: [{ exerciseId: hold, sets: [{ metrics: { weight_kg: 5 }, completed: true }] }],
    });
    expect(wrong.statusCode).toBe(400);
  });

  it('ausgeblendete Katalog-Übung bleibt in eigener Routine nutzbar, sonst nirgends', async () => {
    const hidden = (
      await t.admin.query<{ id: string }>(
        `INSERT INTO exercise (source, exercise_type) VALUES ('admin', 'weight_reps') RETURNING id`,
      )
    ).rows[0]?.id as string;
    await t.admin.query(
      `INSERT INTO exercise_translation (exercise_id, locale, name) VALUES ($1, 'de', 'Altübung')`,
      [hidden],
    );
    const changed = await call('kunde', 'PUT', `/routines/${routineId}`, {
      name: 'Alt',
      exercises: [{ exerciseId: hidden }],
    });
    expect(changed.statusCode, changed.body).toBe(200);
    await t.admin.query(`UPDATE exercise SET status = 'hidden' WHERE id = $1`, [hidden]);

    const workout = await useFromRoutine(hidden, { weight_kg: 40, reps: 10 });
    expect(workout.exercises).toMatchObject([{ name: 'Altübung' }]);
    const other = await call('fremd', 'POST', '/routines', {
      name: 'x',
      exercises: [{ exerciseId: hidden }],
    });
    expect(other.statusCode).toBe(400);
    expect(other.json<Json>().fields?.[0]?.message).toBe('Übung nicht gefunden.');
  });
});
