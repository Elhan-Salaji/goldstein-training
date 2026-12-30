/**
 * Übungen, die der Nutzer nicht sieht, die aber in seinen Routinen oder Workouts
 * stecken (#292): Name und Typ sind überall verfügbar, auch für die App ohne
 * Netz, die Muskel-Auswertung zählt sie, ein neuer Trainer kann sie behalten.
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
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

interface Item {
  id: string;
  name: string;
  exerciseType: string;
  status: string;
  primaryMuscles: { id: number; name: string }[];
}

interface Json {
  id: string;
  items: Item[];
  total: number;
  exercises: { exerciseId: string; name: string }[];
  muscles: { muscleId: number; sets: number }[];
  topMuscles: { muscleId: number }[];
  results: { status: string; fields?: unknown }[];
  changes: unknown;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const WHO = ['kunde', 'trainer', 'neu', 'fremd'] as const;
type Who = (typeof WHO)[number];

describe.skipIf(!hasDatabase)('Unsichtbare Übungen in eigenen Daten', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let hold: string;
  let lift: string;
  let foreign: string;
  let routineId: string;
  let muscleId: number;
  const mailer = new MemoryMailer();
  const cookies = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;

  const call = (who: Who, method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });
  const ok = async (who: Who, method: Method, url: string, payload?: object) => {
    const response = await call(who, method, url, payload);
    expect(response.statusCode, `${method} ${url} ${response.body}`).toBeLessThan(300);
    return response;
  };

  const link = async (trainer: Who): Promise<string> => {
    const asked = await ok('kunde', 'POST', '/trainer-links', {
      trainerEmail: `${trainer}@example.org`,
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    const { id } = asked.json<Json>();
    await ok(trainer, 'POST', `/trainer-links/${id}/accept`, {});
    return id;
  };

  const create = async (who: Who, name: string, exerciseType: string): Promise<string> =>
    (
      await ok(who, 'POST', '/exercises', {
        translations: { de: { name, instructions: 'geheim' } },
        exerciseType,
        primaryMuscles: [muscleId],
      })
    ).json<Json>().id;

  const fetch = async (who: Who, list: string[], extra = '') =>
    (await ok(who, 'GET', `/exercises?ids=${list.join(',')}&limit=100${extra}`)).json<Json>();

  const plan = (...list: string[]) => ({
    name: 'Plan',
    exercises: list.map((exerciseId) => ({ exerciseId, sets: [{ targetMetrics: {} }] })),
  });
  const trainerPut = (who: Who, ...list: string[]) =>
    call(who, 'PUT', `/trainer/clients/${ids.kunde}/routines/${routineId}`, plan(...list));

  const month = new Date().toISOString().slice(0, 7);
  const monthMuscles = async (who: Who, url = `/stats/month?month=${month}`) =>
    (await ok(who, 'GET', url)).json<Json>().muscles;

  beforeAll(async () => {
    t = await createTestDatabase();
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '10000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    muscleId = (
      await t.admin.query<{ id: number }>(
        `INSERT INTO muscle (id, key, name_de, name_latin, is_front, group_id)
         SELECT 1, 'probe', 'Probemuskel', 'M', true, min(id) FROM muscle_group RETURNING id`,
      )
    ).rows[0]?.id as number;
    for (const who of WHO) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
      if (who === 'trainer' || who === 'neu') {
        await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer')`, [
          session.id,
        ]);
        await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [
          session.id,
        ]);
      }
    }
    await link('trainer');
    hold = await create('trainer', 'Trainerhalt', 'duration');
    lift = await create('trainer', 'Trainerzug', 'weight_reps');
    foreign = await create('fremd', 'Geheime Übung', 'duration');
    routineId = (
      await ok('trainer', 'POST', `/trainer/clients/${ids.kunde}/routines`, plan(hold, lift))
    ).json<Json>().id;
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const expectReferences = async () => {
    const list = await fetch('kunde', [hold, lift, foreign, randomUUID()]);
    expect(list.total).toBe(2);
    expect(list.items.map((item) => item.id).sort()).toEqual([hold, lift].sort());
    expect(list.items.find((item) => item.id === hold)).toEqual({
      id: hold,
      name: 'Trainerhalt',
      exerciseType: 'duration',
      source: 'user',
      status: 'hidden',
      own: false,
      category: null,
      primaryMuscles: [{ id: muscleId, name: 'Probemuskel' }],
      secondaryMuscles: [],
      equipment: [],
      thumbnail: null,
      favorite: false,
    });
  };

  it('die App bekommt Name, Typ und Muskeln, fremde und unbekannte IDs fehlen gleich', async () => {
    await expectReferences();
    expect((await fetch('fremd', [hold, randomUUID()])).items).toEqual([]);
  });

  it('Suche, Filter und die eigene Liste zeigen sie nicht', async () => {
    for (const extra of [
      '&q=Trainer',
      '&favorites=true',
      '&scope=own',
      `&muscle=${String(muscleId)}`,
    ]) {
      expect((await fetch('kunde', [hold], extra)).items, extra).toEqual([]);
    }
    expect((await ok('kunde', 'GET', '/exercises?limit=100')).body).not.toContain(hold);
    expect((await call('kunde', 'GET', `/exercises/${hold}`)).statusCode).toBe(404);
  });

  it('Dauer-Übung aus Sicht der App: laden, offline loggen, synchronisieren', async () => {
    const pulled = await ok('kunde', 'GET', '/sync/pull');
    expect(pulled.body).toContain(hold);
    const [known] = (await fetch('kunde', [hold])).items;
    const metrics = known?.exerciseType === 'duration' ? { duration_s: 40 } : { reps: 1 };
    const pushed = await ok('kunde', 'POST', '/sync/push', {
      changes: [
        {
          type: 'workout',
          id: randomUUID(),
          op: 'put',
          routineId,
          data: {
            name: 'Offline',
            startedAt: new Date(Date.now() - 3_600_000).toISOString(),
            endedAt: new Date(Date.now() - 1_800_000).toISOString(),
            exercises: [{ exerciseId: hold, sets: [{ metrics, completed: true }] }],
          },
        },
      ],
    });
    expect(pushed.json<Json>().results).toMatchObject([{ status: 'ok' }]);
  });

  it('die Muskel-Auswertung zählt sie, für Kunde und Trainer', async () => {
    expect(await monthMuscles('kunde')).toMatchObject([{ muscleId, sets: 1 }]);
    expect(
      await monthMuscles('trainer', `/trainer/clients/${ids.kunde}/stats/month?month=${month}`),
    ).toMatchObject([{ muscleId, sets: 1 }]);
    expect((await ok('kunde', 'GET', '/stats/overview')).body).toContain('Probemuskel');
    expect(await monthMuscles('fremd')).toEqual([]);
  });

  it('die Routine des früheren Trainers kann der neue nicht ändern', async () => {
    await link('neu');
    expect((await trainerPut('neu', hold, lift)).statusCode).toBe(404);
  });

  it('in seiner Routine bleibt speicherbar, was der Kunde hineingelegt hat', async () => {
    routineId = (
      await ok('neu', 'POST', `/trainer/clients/${ids.kunde}/routines`, plan())
    ).json<Json>().id;
    const own = await create('kunde', 'Kundenübung', 'weight_reps');
    await ok('trainer', 'DELETE', `/exercises/${lift}`);
    await ok('kunde', 'PUT', `/routines/${routineId}`, plan(hold, lift, own));

    const saved = await trainerPut('neu', hold, lift, own);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json<Json>().exercises).toMatchObject([
      { name: 'Trainerhalt' },
      { name: 'Trainerzug' },
      { name: 'Kundenübung' },
    ]);
    expect((await trainerPut('neu', lift)).statusCode).toBe(200);
    for (const added of [hold, own, foreign]) {
      const response = await trainerPut('neu', lift, added);
      expect(response.statusCode).toBe(400);
      expect(response.body).toContain('Übung nicht gefunden.');
    }
    const fresh = await call('neu', 'POST', `/trainer/clients/${ids.kunde}/routines`, plan(lift));
    expect(fresh.statusCode).toBe(400);
  });

  it('wer die eigene Übung gelöscht hat, kann die Routine trotzdem speichern', async () => {
    const gone = await create('neu', 'Kurzlebig', 'weight_reps');
    await ok('neu', 'PUT', `/trainer/clients/${ids.kunde}/routines/${routineId}`, plan(gone));
    await ok('neu', 'DELETE', `/exercises/${gone}`);
    expect((await trainerPut('neu', gone)).statusCode).toBe(200);
  });

  it('die Datenbank lässt den Trainer auch mit Löschmarke nichts Fremdes eintragen', async () => {
    const attempt = async (sql: string, values: unknown[]) => {
      const client = await t.api.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.user_id', $1, true)", [ids.neu]);
        await expect(client.query(sql, values)).rejects.toMatchObject({ code: '42501' });
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    await attempt(
      `INSERT INTO routine_exercise (user_id, routine_id, exercise_id, position, deleted_at)
       VALUES ($1, $2, $3, 9, now())`,
      [ids.kunde, routineId, foreign],
    );
    await attempt(
      `UPDATE routine_exercise SET exercise_id = $1 WHERE routine_id = $2 AND deleted_at IS NOT NULL`,
      [foreign, routineId],
    );
  });

  it('nach der Löschung des Trainerkontos bleibt alles verfügbar', async () => {
    // Die Löschung der Übung oben gehört zum früheren Trainer, sein Konto folgt.
    await ok('trainer', 'POST', '/api/auth/delete-user', { password: TEST_PASSWORD });
    await expectReferences();
    expect(await monthMuscles('kunde')).toMatchObject([{ muscleId, sets: 1 }]);
  });
});
