import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { MemoryStorage } from '../../src/media/storage.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

const PASSWORT = 'lange-sichere-passphrase-42';
const ORIGIN = { origin: 'https://goldsteinpt.de' };

interface Json {
  id?: unknown;
  total?: number;
  items?: Json[];
  key?: unknown;
  muscleGroups?: Json[];
  muscles?: Json[];
  equipment?: Json[];
  categories?: Json[];
  exerciseTypes?: { type: string; metrics: unknown[] }[];
}

describe.skipIf(!hasDatabase)('Übungs-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const config = testConfig();
  let wgerId: string;
  const cookies: Record<'anna' | 'ben' | 'chef', string> = { anna: '', ben: '', chef: '' };

  const call = (
    who: keyof typeof cookies | null,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, ...(who === null ? {} : { cookie: cookies[who] }) },
    });

  const signUpAndIn = async (email: string): Promise<{ cookie: string; id: string }> => {
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, payload, headers: ORIGIN });
    await post('/api/auth/sign-up/email', { name: 'Test', email, password: PASSWORT });
    const link = /https?:\/\/\S+/.exec(mailer.lastTo(email)?.text ?? '')?.[0];
    if (link === undefined) throw new Error('Keine Bestätigungsmail');
    const url = new URL(link);
    await app.inject({ method: 'GET', url: url.pathname + url.search });
    const response = await post('/api/auth/sign-in/email', { email, password: PASSWORT });
    const setCookie = [response.headers['set-cookie'] ?? []].flat();
    const cookie = setCookie.find((c) => c.startsWith('gt.session_token='))?.split(';')[0] ?? '';
    const me = await app.inject({ method: 'GET', url: '/me', headers: { cookie } });
    return { cookie, id: (me.json() as { id: string }).id };
  };

  const eigeneUebung = {
    translations: { de: { name: 'Kniebeuge am Pfosten', instructions: 'Langsam.' } },
    exerciseType: 'bodyweight_reps',
    primaryMuscles: [4],
    secondaryMuscles: [5],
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
    wgerId = rows[0]?.id ?? '';

    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: false,
      services: { db: t.api.db, auth, mailer, storage: new MemoryStorage() },
    });
    await app.ready();

    cookies.anna = (await signUpAndIn('anna@example.org')).cookie;
    cookies.ben = (await signUpAndIn('ben@example.org')).cookie;
    const chef = await signUpAndIn('chef@example.org');
    cookies.chef = chef.cookie;
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [chef.id]);
    // Die 2FA-Einrichtung selbst testet auth.test.ts, hier reicht das Kennzeichen.
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [chef.id]);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe('Liste und Suche', () => {
    it('ohne Anmeldung 401', async () => {
      expect((await call(null, 'GET', '/exercises')).statusCode).toBe(401);
      expect((await call(null, 'GET', `/exercises/${wgerId}`)).statusCode).toBe(401);
    });

    it('findet Übungen über den deutschen und den englischen Namen', async () => {
      for (const q of ['bankdr', 'BENCH', 'Drücken LH']) {
        const body = (await call('anna', 'GET', `/exercises?q=${encodeURIComponent(q)}`)).json();
        expect(body).toMatchObject({ total: 1, items: [{ id: wgerId, name: 'Bankdrücken LH' }] });
      }
      const none = (await call('anna', 'GET', '/exercises?q=%25')).json() as Json;
      expect(none.total).toBe(0);
    });

    it('filtert nach Muskel, Gerät und Kategorie', async () => {
      const hits = async (query: string) =>
        ((await call('anna', 'GET', `/exercises?${query}`)).json() as Json).total;
      expect(await hits('muscle=4')).toBe(1);
      expect(await hits('muscle=5')).toBe(1);
      expect(await hits('equipment=8')).toBe(1);
      expect(await hits('category=11')).toBe(1);
      expect(await hits('category=10')).toBe(0);
      // Die Gruppe zählt nur über primäre Muskeln: Brust ja, Trizeps (sekundär) nicht (#142).
      expect(await hits('group=1')).toBe(1);
      expect(await hits('group=4')).toBe(0);
    });

    it('lehnt ungültige Parameter ab', async () => {
      for (const query of [
        'limit=1000',
        'muscle=abc',
        'group=abc',
        'scope=fremde',
        'unbekannt=1',
      ]) {
        expect((await call('anna', 'GET', `/exercises?${query}`)).statusCode).toBe(400);
      }
      expect((await call('anna', 'GET', '/exercises/123')).statusCode).toBe(400);
    });

    it('liefert Lizenzangaben für die Namensnennung', async () => {
      const body = (await call('anna', 'GET', `/exercises/${wgerId}`)).json();
      expect(body).toMatchObject({
        source: 'wger',
        own: false,
        modified: false,
        license: { name: 'CC-BY-SA 3', author: 'sistab2' },
        primaryMuscles: [{ id: 4 }],
        secondaryMuscles: [{ id: 5 }],
      });
    });
  });

  describe('Eigene Übungen', () => {
    let id: string;

    it('legt eine eigene Übung an', async () => {
      const response = await call('anna', 'POST', '/exercises', eigeneUebung);
      expect(response.statusCode).toBe(201);
      const body = response.json() as Json;
      expect(body).toMatchObject({
        name: 'Kniebeuge am Pfosten',
        source: 'user',
        own: true,
        license: null,
      });
      id = body.id as string;
    });

    it('andere sehen, ändern und löschen sie nicht (IDOR)', async () => {
      expect((await call('ben', 'GET', `/exercises/${id}`)).statusCode).toBe(404);
      expect(((await call('ben', 'GET', '/exercises?q=Pfosten')).json() as Json).total).toBe(0);
      const patch = await call('ben', 'PATCH', `/exercises/${id}`, { exerciseType: 'duration' });
      expect(patch.statusCode).toBe(404);
      expect((await call('ben', 'DELETE', `/exercises/${id}`)).statusCode).toBe(404);
      // Auch der Admin-Weg ändert keine eigenen Übungen anderer.
      const admin = await call('chef', 'PATCH', `/admin/exercises/${id}`, { status: 'hidden' });
      expect(admin.statusCode).toBe(404);
    });

    it('Favoriten: eigene oben, fremde unsichtbar, nur sichtbare Übungen (IDOR)', async () => {
      expect((await call('anna', 'PUT', `/exercises/${wgerId}/favorite`)).statusCode).toBe(204);
      // Doppelt ist dasselbe.
      expect((await call('anna', 'PUT', `/exercises/${wgerId}/favorite`)).statusCode).toBe(204);
      const list = (await call('anna', 'GET', '/exercises')).json() as {
        items: { id: string; favorite: boolean }[];
      };
      expect(list.items[0]).toMatchObject({ id: wgerId, favorite: true });
      expect(list.items.filter((item) => item.favorite)).toHaveLength(1);
      const only = (await call('anna', 'GET', '/exercises?favorites=true')).json() as Json;
      expect(only.total).toBe(1);
      // Ben sieht Annas Favoriten nicht.
      expect((await call('ben', 'GET', `/exercises/${wgerId}`)).json()).toMatchObject({
        favorite: false,
      });
      expect(((await call('ben', 'GET', '/exercises?favorites=true')).json() as Json).total).toBe(
        0,
      );
      // Annas eigene Übung kann Ben nicht markieren.
      expect((await call('ben', 'PUT', `/exercises/${id}/favorite`)).statusCode).toBe(404);
      expect((await call('anna', 'DELETE', `/exercises/${wgerId}/favorite`)).statusCode).toBe(204);
      expect(((await call('anna', 'GET', '/exercises?favorites=true')).json() as Json).total).toBe(
        0,
      );
    });

    it('gemeinsame Übungen lassen sich über den Nutzer-Weg nicht ändern', async () => {
      const response = await call('anna', 'PATCH', `/exercises/${wgerId}`, {
        exerciseType: 'duration',
      });
      expect(response.statusCode).toBe(404);
      expect((await call('anna', 'DELETE', `/exercises/${wgerId}`)).statusCode).toBe(404);
    });

    it('prüft Eingaben', async () => {
      const bad = [
        { ...eigeneUebung, translations: { de: { name: ' ' } } },
        { ...eigeneUebung, exerciseType: 'yoga' },
        { ...eigeneUebung, primaryMuscles: [4], secondaryMuscles: [4] },
        { ...eigeneUebung, source: 'wger' },
        { ...eigeneUebung, ownerId: '01938a6e-0000-7000-8000-0000000000b1' },
      ];
      for (const payload of bad) {
        expect((await call('anna', 'POST', '/exercises', payload)).statusCode).toBe(400);
      }
      const unknown = await call('anna', 'POST', '/exercises', {
        ...eigeneUebung,
        equipment: [999],
      });
      expect(unknown.statusCode).toBe(400);
      const partly = await call('anna', 'PATCH', `/exercises/${id}`, { primaryMuscles: [5] });
      expect(partly.statusCode).toBe(400);
    });

    it('ändert nur die angegebenen Felder', async () => {
      const response = await call('anna', 'PATCH', `/exercises/${id}`, {
        translations: { de: { name: 'Pfosten-Kniebeuge' } },
        equipment: [8],
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        name: 'Pfosten-Kniebeuge',
        instructions: '',
        exerciseType: 'bodyweight_reps',
        primaryMuscles: [{ id: 4 }],
        equipment: [{ id: 8 }],
      });
    });

    it('löscht sie, danach ist sie weg', async () => {
      expect((await call('anna', 'DELETE', `/exercises/${id}`)).statusCode).toBe(204);
      expect((await call('anna', 'GET', `/exercises/${id}`)).statusCode).toBe(404);
      expect((await call('anna', 'DELETE', `/exercises/${id}`)).statusCode).toBe(404);
      const { rows } = await t.admin.query(`SELECT deleted_at FROM exercise WHERE id = $1`, [id]);
      expect(rows[0]).toMatchObject({ deleted_at: expect.any(Date) });
    });
  });

  describe('Admin', () => {
    it('nur Admins mit 2FA', async () => {
      const create = await call('anna', 'POST', '/admin/exercises', eigeneUebung);
      expect(create.statusCode).toBe(403);
      const patch = await call('anna', 'PATCH', `/admin/exercises/${wgerId}`, { status: 'hidden' });
      expect(patch.statusCode).toBe(403);
    });

    it('legt gemeinsame Übungen an, alle sehen sie, protokolliert', async () => {
      const response = await call('chef', 'POST', '/admin/exercises', {
        ...eigeneUebung,
        translations: {
          de: { name: 'Farmers Walk', instructions: '' },
          en: { name: "Farmer's Walk", instructions: '' },
        },
        exerciseType: 'weight_distance',
      });
      expect(response.statusCode).toBe(201);
      const body = response.json() as Json;
      expect(body).toMatchObject({ source: 'admin', own: false, license: null });
      expect((await call('ben', 'GET', `/exercises/${String(body.id)}`)).statusCode).toBe(200);
      const { rows } = await t.admin.query(`SELECT action FROM audit_log WHERE target_id = $1`, [
        body.id,
      ]);
      expect(rows).toEqual([{ action: 'exercise.create' }]);
    });

    it('ändert wger-Übungen, der Import überschreibt das nicht mehr', async () => {
      const response = await call('chef', 'PATCH', `/admin/exercises/${wgerId}`, {
        translations: { de: { name: 'Bankdrücken mit Langhantel', instructions: 'Neu.' } },
        exerciseType: 'weight_reps',
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ modified: true, license: { name: 'CC-BY-SA 3' } });

      const item = transformExercise(bankdruecken, licenses);
      if (item === null) throw new Error('Fixture ungültig');
      await importExercises(t.migrator.db, [item]);
      const after = (await call('anna', 'GET', `/exercises/${wgerId}`)).json();
      expect(after).toMatchObject({ name: 'Bankdrücken mit Langhantel', instructions: 'Neu.' });
    });

    it('blendet aus: Nutzer sehen die Übung nicht mehr, der Admin schon', async () => {
      const hide = await call('chef', 'PATCH', `/admin/exercises/${wgerId}`, { status: 'hidden' });
      expect(hide.json()).toMatchObject({ status: 'hidden' });
      expect((await call('anna', 'GET', `/exercises/${wgerId}`)).statusCode).toBe(404);
      const forUser = (await call('anna', 'GET', '/exercises?status=all')).json() as Json;
      expect((forUser.items as Json[]).map((item) => item.id)).not.toContain(wgerId);
      const forAdmin = (await call('chef', 'GET', '/exercises?status=hidden')).json() as Json;
      expect(forAdmin).toMatchObject({ total: 1, items: [{ id: wgerId }] });
      await call('chef', 'PATCH', `/admin/exercises/${wgerId}`, { status: 'active' });
      expect((await call('anna', 'GET', `/exercises/${wgerId}`)).statusCode).toBe(200);
    });
  });

  it('liefert bestimmte Übungen über ids', async () => {
    const other = '00000000-0000-7000-8000-000000000000';
    const body = (await call('anna', 'GET', `/exercises?ids=${wgerId},${other}`)).json() as Json;
    expect(body).toMatchObject({ total: 1, items: [{ id: wgerId }] });
    expect((await call('anna', 'GET', '/exercises?ids=kaputt')).statusCode).toBe(400);
  });

  it('liefert Stammdaten', async () => {
    const body = (await call('anna', 'GET', '/master-data')).json() as Json;
    expect(body.muscles).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 4, isFront: true, groupId: 1 })]),
    );
    // Muskelgruppen in Anzeigereihenfolge und Muskeln, die wger nicht kennt (#142).
    expect(body.muscleGroups?.map((group) => group.key)).toEqual([
      'chest',
      'back',
      'shoulders',
      'arms',
      'core',
      'legs',
      'glutes',
    ]);
    expect(body.muscles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 101, name: 'Unterarme', groupId: 4 }),
        expect.objectContaining({ id: 105, name: 'Hintere Schulter', groupId: 3 }),
      ]),
    );
    expect((body.equipment as Json[]).length).toBeGreaterThan(0);
    expect((body.categories as Json[]).length).toBeGreaterThan(0);
    expect(body.exerciseTypes?.find((entry) => entry.type === 'weight_reps')?.metrics).toEqual([
      expect.objectContaining({ key: 'weight_kg', required: true, valueType: 'decimal' }),
      expect.objectContaining({ key: 'reps', required: true, valueType: 'integer' }),
      expect.objectContaining({ key: 'rpe', required: false, min: 1, max: 10 }),
    ]);
  });

  it('jede Route aus der OpenAPI-Beschreibung gibt es', async () => {
    const doc = (await call(null, 'GET', '/openapi.json')).json() as {
      paths: Record<string, Record<string, unknown>>;
    };
    const routes = Object.entries(doc.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => ({
        method: method.toUpperCase() as 'GET',
        url: path.replace(/\{(\w+)\}/g, ':$1'),
      })),
    );
    expect(routes.length).toBeGreaterThanOrEqual(8);
    for (const route of routes) {
      expect(app.hasRoute(route), `${route.method} ${route.url}`).toBe(true);
    }
  });
});
