import { TRAINER_SHARING_CONSENT } from '@gt/contracts';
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

interface Link {
  id: string;
  status: string;
  role: string;
  partner: { name: string; email: string } | null;
}
interface Json {
  id?: string;
  error?: string;
  fields?: { field: string; message: string }[];
  assignedByTrainer?: boolean;
  workouts?: number;
  startedAt?: string;
  totals?: { workouts: number; completedSets: number };
  muscleGroups?: { name: string; sets: number }[];
  body?: string;
  trainerName?: string;
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe.skipIf(!hasDatabase)('Trainer-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  let workoutId: string;
  const mailer = new MemoryMailer();
  const cookies = { kunde: '', trainer: '', fremd: '', anderer: '', admin: '' };
  const ids = { kunde: '', trainer: '' };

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
  const ask = (who: keyof typeof cookies, email: string) =>
    call(who, 'POST', '/trainer-links', {
      trainerEmail: email,
      consentVersion: TRAINER_SHARING_CONSENT.version,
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
    bench = (await t.admin.query<{ id: string }>(`SELECT id FROM exercise`)).rows[0]?.id ?? '';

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
    for (const who of ['kunde', 'trainer', 'fremd', 'anderer', 'admin'] as const) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      if (who === 'kunde' || who === 'trainer') ids[who] = session.id;
      if (who === 'trainer' || who === 'fremd' || who === 'admin') {
        await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, $2)`, [
          session.id,
          who === 'admin' ? 'admin' : 'trainer',
        ]);
        await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [
          session.id,
        ]);
      }
    }
    // Ein abgeschlossenes Workout des Kunden.
    const started = (
      await call('kunde', 'POST', '/workouts', { startedAt: hoursAgo(2) })
    ).json() as Json;
    workoutId = started.id ?? '';
    await call('kunde', 'PUT', `/workouts/${workoutId}`, {
      name: 'Push',
      startedAt: hoursAgo(2),
      exercises: [
        { exerciseId: bench, sets: [{ metrics: { weight_kg: 80, reps: 5 }, completed: true }] },
      ],
    });
    await call('kunde', 'POST', `/workouts/${workoutId}/finish`, {});
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  let linkId: string;

  it('Admin bekommt nur die eigene Rolle, nicht die der Trainer', async () => {
    // Die RLS zeigt Admins alle Zeilen aus user_role.
    expect((await call('admin', 'GET', '/me')).json()).toMatchObject({ roles: ['admin'] });
    const route = await call('admin', 'GET', `/trainer/clients/${ids.kunde}/workouts`);
    expect(route.statusCode).toBe(403);
    expect(route.json()).toEqual({ error: 'Keine Berechtigung' });
  });

  it('nur Trainer lassen sich anfragen, ohne Adressen preiszugeben', async () => {
    const none = await ask('kunde', 'anderer@example.org');
    expect(none.statusCode).toBe(400);
    expect((none.json() as Json).fields?.[0]?.message).toBe(
      'Unter dieser Adresse gibt es keinen Trainer.',
    );
    expect((await ask('trainer', 'trainer@example.org')).statusCode).toBe(400);
    const old = await call('kunde', 'POST', '/trainer-links', {
      trainerEmail: 'trainer@example.org',
      consentVersion: '2026-12-04',
    });
    expect(old.statusCode).toBe(400);
    expect((old.json() as Json).fields?.[0]?.message).toContain('App-Version ist veraltet');
  });

  it('Anfrage mit Freigabe, beide sehen das Gegenüber', async () => {
    const response = await ask('kunde', 'TRAINER@example.org');
    expect(response.statusCode).toBe(201);
    const link = response.json() as Link;
    linkId = link.id;
    expect(link).toMatchObject({
      status: 'requested',
      role: 'client',
      partner: { email: 'trainer@example.org' },
    });
    expect((await ask('kunde', 'trainer@example.org')).statusCode).toBe(409);
    const forTrainer = (await call('trainer', 'GET', '/trainer-links')).json() as Link[];
    expect(forTrainer).toMatchObject([
      { id: linkId, role: 'trainer', partner: { email: 'kunde@example.org' } },
    ]);
    const consents = await t.admin.query(
      `SELECT revoked_at FROM consent WHERE purpose = 'trainer_sharing'`,
    );
    expect(consents.rows).toEqual([{ revoked_at: null }]);
  });

  it('vor dem Annehmen sieht der Trainer nichts', async () => {
    const response = await call('trainer', 'GET', `/trainer/clients/${ids.kunde}/workouts`);
    expect(response.statusCode).toBe(404);
  });

  it('nur der angefragte Trainer nimmt an, der Kunde nicht', async () => {
    expect((await call('kunde', 'POST', `/trainer-links/${linkId}/accept`)).statusCode).toBe(403);
    expect((await call('fremd', 'POST', `/trainer-links/${linkId}/accept`)).statusCode).toBe(404);
    const accepted = await call('trainer', 'POST', `/trainer-links/${linkId}/accept`);
    expect(accepted.statusCode).toBe(200);
    expect((accepted.json() as Link).status).toBe('active');
    expect((await call('trainer', 'POST', `/trainer-links/${linkId}/decline`)).statusCode).toBe(
      409,
    );
  });

  it('aktiver Trainer sieht Workouts und Statistik, ein fremder nicht', async () => {
    const list = (
      await call('trainer', 'GET', `/trainer/clients/${ids.kunde}/workouts`)
    ).json() as Json[];
    expect(list.map((entry) => entry.id)).toEqual([workoutId]);
    const detail = await call(
      'trainer',
      'GET',
      `/trainer/clients/${ids.kunde}/workouts/${workoutId}`,
    );
    expect(detail.statusCode).toBe(200);
    const stats = (
      await call('trainer', 'GET', `/trainer/clients/${ids.kunde}/stats?range=1m`)
    ).json() as Json;
    expect(stats.workouts).toBe(1);
    expect((await call('fremd', 'GET', `/trainer/clients/${ids.kunde}/workouts`)).statusCode).toBe(
      404,
    );
    // Monatsüberblick des Kunden (#155), Monat des Workouts in Berliner Zeit.
    const month = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date(list[0]?.startedAt ?? ''));
    const monthUrl = `/trainer/clients/${ids.kunde}/stats/month?month=${month}`;
    const overview = (await call('trainer', 'GET', monthUrl)).json() as Json;
    expect(overview.totals).toMatchObject({ workouts: 1, completedSets: 1 });
    expect(overview.muscleGroups?.find((group) => group.name === 'Brust')?.sets).toBe(1);
    expect((await call('fremd', 'GET', monthUrl)).statusCode).toBe(404);
    expect((await call('trainer', 'GET', `${monthUrl}x`)).statusCode).toBe(400);
    // Der Kunde selbst ist kein Trainer.
    expect(
      (await call('kunde', 'GET', `/trainer/clients/${ids.trainer}/workouts`)).statusCode,
    ).toBe(403);
  });

  it('in der Community sieht der Trainer nicht mehr als andere', async () => {
    const profile = (who: 'kunde' | 'trainer') =>
      call(who, 'PUT', '/profile', { username: who, displayName: who, privacy: 'public' });
    // Das Workout entstand ohne Profil und ist damit privat.
    expect((await profile('kunde')).statusCode).toBeLessThan(300);
    await profile('trainer');
    await call('trainer', 'POST', `/profiles/${ids.kunde}/follow`);

    const url = `/community/workouts/${workoutId}`;
    expect((await call('trainer', 'GET', url)).statusCode).toBe(404);
    expect((await call('trainer', 'GET', '/feed')).body).not.toContain(workoutId);
    const own = `/profiles/${ids.kunde}/workouts`;
    expect((await call('trainer', 'GET', own)).body).not.toContain(workoutId);
    expect((await call('trainer', 'GET', `/profiles/${ids.kunde}`)).json()).toMatchObject({
      workouts: 0,
    });
    expect((await call('trainer', 'PUT', `/workouts/${workoutId}/like`)).statusCode).toBe(404);
    expect((await call('trainer', 'GET', `/workouts/${workoutId}/comments`)).statusCode).toBe(404);
    const comment = { body: 'Stark' };
    expect(
      (await call('trainer', 'POST', `/workouts/${workoutId}/comments`, comment)).statusCode,
    ).toBe(404);
    // Der Kunde selbst sieht es, der Trainer weiter über seine Route.
    expect((await call('kunde', 'GET', url)).statusCode).toBe(200);
    expect((await call('kunde', 'GET', '/feed')).body).toContain(workoutId);
    expect(
      (await call('trainer', 'GET', `/trainer/clients/${ids.kunde}/workouts/${workoutId}`))
        .statusCode,
    ).toBe(200);
  });

  let routineId: string;

  it('Trainer weist eine Routine zu und ändert sie, der Kunde sieht sie', async () => {
    const created = await call('trainer', 'POST', `/trainer/clients/${ids.kunde}/routines`, {
      name: 'Plan Woche 1',
      exercises: [{ exerciseId: bench, sets: [{ targetMetrics: { weight_kg: 82.5, reps: 5 } }] }],
    });
    expect(created.statusCode).toBe(201);
    routineId = (created.json() as Json).id ?? '';
    const mine = (await call('kunde', 'GET', `/routines/${routineId}`)).json() as Json;
    expect(mine.assignedByTrainer).toBe(true);
    // Der Trainer liest sie zum Bearbeiten im Ganzen.
    const detail = await call(
      'trainer',
      'GET',
      `/trainer/clients/${ids.kunde}/routines/${routineId}`,
    );
    expect(detail.statusCode).toBe(200);
    expect((detail.json() as Json).id).toBe(routineId);
    const updated = await call(
      'trainer',
      'PUT',
      `/trainer/clients/${ids.kunde}/routines/${routineId}`,
      {
        name: 'Plan Woche 2',
        exercises: [],
      },
    );
    expect(updated.statusCode).toBe(200);
    // Eigene Routinen des Kunden darf der Trainer nicht ändern.
    const own = (
      await call('kunde', 'POST', '/routines', { name: 'Meine', exercises: [] })
    ).json() as Json;
    const foreign = await call(
      'trainer',
      'PUT',
      `/trainer/clients/${ids.kunde}/routines/${own.id ?? ''}`,
      {
        name: 'Übernommen',
        exercises: [],
      },
    );
    expect(foreign.statusCode).toBe(404);
    const audit = await t.admin.query(
      `SELECT action FROM audit_log WHERE action LIKE 'trainer_link.%' ORDER BY id`,
    );
    expect(audit.rows.map((row: { action: string }) => row.action)).toEqual([
      'trainer_link.request',
      'trainer_link.accept',
      'trainer_link.assign_routine',
      'trainer_link.update_routine',
    ]);
  });

  it('Feedback zu einem Workout, Kunde liest es', async () => {
    const response = await call(
      'trainer',
      'POST',
      `/trainer/clients/${ids.kunde}/workouts/${workoutId}/feedback`,
      {
        body: 'Sauber gedrückt, nächste Woche 82,5 kg.',
      },
    );
    expect(response.statusCode).toBe(201);
    const feedback = (
      await call('kunde', 'GET', `/workouts/${workoutId}/feedback`)
    ).json() as Json[];
    expect(feedback).toMatchObject([
      { body: 'Sauber gedrückt, nächste Woche 82,5 kg.', trainerName: 'Test' },
    ]);
    expect((await call('anderer', 'GET', `/workouts/${workoutId}/feedback`)).json()).toEqual([]);
  });

  it('Kunde beendet: Freigabe widerrufen, Trainer sieht nichts mehr', async () => {
    const ended = await call('kunde', 'POST', `/trainer-links/${linkId}/end`);
    expect(ended.statusCode).toBe(200);
    expect((ended.json() as Link).status).toBe('ended');
    const consents = await t.admin.query(
      `SELECT revoked_at FROM consent WHERE purpose = 'trainer_sharing'`,
    );
    expect(consents.rows[0]).toMatchObject({ revoked_at: expect.any(Date) });
    expect(
      (await call('trainer', 'GET', `/trainer/clients/${ids.kunde}/workouts`)).statusCode,
    ).toBe(404);
    expect(
      (
        await call(
          'trainer',
          'POST',
          `/trainer/clients/${ids.kunde}/workouts/${workoutId}/feedback`,
          { body: 'x' },
        )
      ).statusCode,
    ).toBe(404);
    // Nach dem Ende kein Name mehr, die Verbindung bleibt als Eintrag.
    const links = (await call('trainer', 'GET', '/trainer-links')).json() as Link[];
    expect(links[0]).toMatchObject({ status: 'ended', partner: null });
    // Neue Anfrage ist möglich.
    expect((await ask('kunde', 'trainer@example.org')).statusCode).toBe(201);
  });
});
