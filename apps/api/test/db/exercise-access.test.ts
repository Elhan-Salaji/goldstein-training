/** Eigene Übungen anderer sind über keine Route mit Übungs-ID lesbar (#274). */
import { TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

type Who = 'owner' | 'stranger' | 'follower' | 'trainer' | 'admin';
const NAME = 'Geheimer Spezialzug';

describe.skipIf(!hasDatabase)('Zugriff auf eigene Übungen anderer', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const cookies: Record<Who, string> = {
    owner: '',
    stranger: '',
    follower: '',
    trainer: '',
    admin: '',
  };
  const ids: Record<Who, string> = { ...cookies };
  let exercise = '';
  let workout = '';
  let link = '';

  const call = (
    who: Who,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ): Promise<LightMyRequestResponse> =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });
  const idOf = async (response: Promise<LightMyRequestResponse>) =>
    ((await response).json() as { id: string }).id;
  const profile = (who: Who) =>
    call(who, 'PUT', '/profile', { username: who, displayName: who, privacy: 'public' });
  const sets = [{ metrics: { weight_kg: 20, reps: 8 }, completed: true }];

  beforeAll(async () => {
    t = await createTestDatabase();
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
    for (const who of Object.keys(cookies) as Who[]) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
    }
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer')`, [
      ids.trainer,
    ]);
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [ids.admin]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = ANY($1)`, [
      [ids.trainer, ids.admin],
    ]);
    for (const who of ['owner', 'stranger', 'follower'] as const) await profile(who);
    await call('follower', 'POST', `/profiles/${ids.owner}/follow`);

    exercise = await idOf(
      call('owner', 'POST', '/exercises', {
        translations: { de: { name: NAME } },
        exerciseType: 'weight_reps',
      }),
    );
    const startedAt = new Date(Date.now() - 3_600_000).toISOString();
    workout = await idOf(call('owner', 'POST', '/workouts', { startedAt }));
    await call('owner', 'PUT', `/workouts/${workout}`, {
      name: 'Zug',
      startedAt,
      exercises: [{ exerciseId: exercise, sets }],
    });
    await call('owner', 'POST', `/workouts/${workout}/finish`, {});

    link = await idOf(
      call('owner', 'POST', '/trainer-links', {
        trainerEmail: 'trainer@example.org',
        consentVersion: TRAINER_SHARING_CONSENT.version,
      }),
    );
    expect(
      (await call('trainer', 'POST', `/trainer-links/${link}/accept`)).statusCode,
    ).toBeLessThan(300);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  // Die RLS zeigt Admins jede Übung, die API darf sie trotzdem nicht ausgeben (ADR 0007).
  it.each(['stranger', 'follower', 'admin'] as const)(
    '%s: 404 wie bei unbekannter ID',
    async (who) => {
      // Die ID steht in der Community, der Name dort bleibt sichtbar (bzw. maskiert).
      const shown = await call(who, 'GET', `/community/workouts/${workout}`);
      expect(shown.body).toContain(exercise);
      const unknown = '01938a6e-0000-7000-8000-0000000000ff';
      const routes = [
        ['GET', (id: string) => `/stats/exercises/${id}`, undefined],
        ['GET', (id: string) => `/exercises/${id}`, undefined],
        ['PATCH', (id: string) => `/exercises/${id}`, { translations: { de: { name: 'x' } } }],
        ['DELETE', (id: string) => `/exercises/${id}`, undefined],
        ['PUT', (id: string) => `/exercises/${id}/favorite`, undefined],
      ] as const;
      for (const [method, url, payload] of routes) {
        const real = await call(who, method, url(exercise), payload);
        const none = await call(who, method, url(unknown), payload);
        expect([url(''), method, real.statusCode]).toEqual([url(''), method, 404]);
        expect(real.body).toBe(none.body);
      }
      for (const url of ['/exercises', '/exercises?status=all', '/exercises?q=Spezialzug']) {
        expect((await call(who, 'GET', url)).body).not.toContain(NAME);
      }
      expect((await call(who, 'GET', `/exercises?ids=${exercise}`)).json()).toMatchObject({
        items: [],
        total: 0,
      });
    },
  );

  it.each(['stranger', 'admin'] as const)(
    '%s: fremde Übungen nicht in eigene Daten',
    async (who) => {
      const startedAt = new Date().toISOString();
      const own = await idOf(call(who, 'POST', '/workouts', { startedAt }));
      const saved = await call(who, 'PUT', `/workouts/${own}`, {
        name: 'x',
        startedAt,
        exercises: [{ exerciseId: exercise, sets }],
      });
      expect(saved.statusCode).toBe(400);
      const routine = await call(who, 'POST', '/routines', {
        name: 'x',
        exercises: [{ exerciseId: exercise, sets: [] }],
      });
      expect(routine.statusCode).toBe(400);
      const previous = await call(
        who,
        'GET',
        `/workouts/${own}/previous-sets?exerciseId=${exercise}`,
      );
      expect(previous.json()).toEqual({ exerciseId: exercise, sets: [] });
      // Sonst bliebe ein offenes Workout für die nächsten Tests.
      await call(who, 'DELETE', `/workouts/${own}`);
    },
  );

  it('enthaltene Übungen bleiben korrigierbar, auch verwaist', async () => {
    const orphan = await idOf(
      call('admin', 'POST', '/exercises', {
        translations: { de: { name: 'Altbestand' } },
        exerciseType: 'weight_reps',
      }),
    );
    const startedAt = new Date().toISOString();
    const own = await idOf(call('admin', 'POST', '/workouts', { startedAt }));
    const data = { name: 'x', startedAt, exercises: [{ exerciseId: orphan, sets }] };
    expect((await call('admin', 'PUT', `/workouts/${own}`, data)).statusCode).toBe(200);
    // So sieht ein Altbestand aus: fremd und gelöscht, aber im eigenen Workout.
    await t.admin.query(`UPDATE exercise SET owner_id = $1, deleted_at = now() WHERE id = $2`, [
      ids.owner,
      orphan,
    ]);
    expect((await call('admin', 'PUT', `/workouts/${own}`, data)).statusCode).toBe(200);
  });

  it.each(['owner', 'trainer'] as const)('%s: Statistik wie bisher', async (who) => {
    const response = await call(who, 'GET', `/stats/exercises/${exercise}`);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: NAME });
  });

  it('nach dem Ende der Betreuung sieht der Trainer nichts mehr', async () => {
    expect((await call('owner', 'POST', `/trainer-links/${link}/end`)).statusCode).toBeLessThan(
      300,
    );
    expect((await call('trainer', 'GET', `/stats/exercises/${exercise}`)).statusCode).toBe(404);
  });
});
