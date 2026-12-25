import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mediaCleanup } from '../../src/account/cleanup.ts';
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
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

interface Export {
  account: { email: string };
  data: Record<string, Record<string, unknown>[]>;
}

describe.skipIf(!hasDatabase)('Konto: Export und Löschen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  const storage = new MemoryStorage();
  const anna = { cookie: '', id: '' };
  const ben = { cookie: '', id: '' };
  const mediaId = '0193a0a0-0000-7000-8000-0000000000aa';

  const call = (
    who: { cookie: string },
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: who.cookie },
    });

  const count = async (table: string, column: string, id: string) =>
    Number(
      (
        await t.admin.query<{ n: string }>(
          `SELECT count(*) AS n FROM ${table} WHERE ${column} = $1`,
          [id],
        )
      ).rows[0]?.n,
    );

  /** Routine, eigene Übung und ein abgeschlossenes Workout. */
  const seed = async (who: { cookie: string }, notes: string) => {
    await call(who, 'POST', '/exercises', {
      translations: { de: { name: 'Eigene Übung' } },
      exerciseType: 'duration',
    });
    await call(who, 'POST', '/routines', { name: 'Push', exercises: [{ exerciseId: bench }] });
    const started = await call(who, 'POST', '/workouts', {});
    const { id, startedAt } = started.json() as { id: string; startedAt: string };
    await call(who, 'PUT', `/workouts/${id}`, {
      name: 'Push',
      notes,
      startedAt,
      exercises: [
        { exerciseId: bench, sets: [{ metrics: { weight_kg: 80, reps: 5 }, completed: true }] },
      ],
    });
    await call(who, 'POST', `/workouts/${id}/finish`, {});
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
    bench = (await t.admin.query<{ id: string }>(`SELECT id FROM exercise`)).rows[0]?.id ?? '';

    const config = testConfig();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
      accountCleanup: mediaCleanup(t.api.db, storage),
    });
    app = await buildApp({
      config,
      logger: false,
      services: { db: t.api.db, auth, mailer, storage },
    });
    await app.ready();
    Object.assign(anna, await signUpAndIn(app, mailer, 'anna@example.org'));
    Object.assign(ben, await signUpAndIn(app, mailer, 'ben@example.org'));
    await seed(anna, '=HYPERLINK("https://example.org","klick")');
    await seed(ben, '');

    await t.admin.query(
      `INSERT INTO media (id, owner_id, mime, bytes, width, height, sha256, source)
       VALUES ($1, $2, 'image/webp', 10, 1, 1, 'x', 'user')`,
      [mediaId, anna.id],
    );
    await storage.put(mediaId, 'full', Buffer.from('bild'));
    await storage.put(mediaId, 'thumb', Buffer.from('klein'));
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('Export als JSON: eigene Daten ohne interne Felder, nichts von Ben', async () => {
    const response = await call(anna, 'GET', '/account/export');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="goldstein-training-/,
    );
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json() as Export;
    expect(body.account.email).toBe('anna@example.org');
    expect(body.data['workout']).toHaveLength(1);
    expect(body.data['workout_set']).toHaveLength(1);
    expect(body.data['routine']).toHaveLength(1);
    expect(body.data['exercise']).toHaveLength(1);
    expect(body.data['exercise_translation']).toEqual([
      expect.objectContaining({ name: 'Eigene Übung' }),
    ]);
    expect(body.data['personal_record']?.length).toBeGreaterThan(0);
    expect(body.data['media']).toHaveLength(1);
    const keys = Object.values(body.data).flatMap((rows) => rows.flatMap(Object.keys));
    expect(keys).not.toContain('user_id');
    expect(keys).not.toContain('server_seq');
    expect(JSON.stringify(body)).not.toContain('ben@example.org');
  });

  it('Export als CSV: eine Zeile pro Satz, Formeln entschärft', async () => {
    const response = await call(anna, 'GET', '/account/export/workouts.csv');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    const lines = response.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^workout_id,workout_name,started_at/);
    expect(lines[1]).toContain('Bankdrücken LH');
    expect(lines[1]).toContain(`"'=HYPERLINK(""https://example.org"",""klick"")"`);
  });

  it('ohne Anmeldung kein Export', async () => {
    expect((await app.inject({ method: 'GET', url: '/account/export' })).statusCode).toBe(401);
  });

  it('Löschen mit falschem Passwort scheitert', async () => {
    const response = await call(anna, 'POST', '/api/auth/delete-user', {
      password: 'falsch-falsch-falsch',
    });
    expect(response.statusCode).toBe(400);
    expect(await count('"user"', 'id', anna.id)).toBe(1);
  });

  it('Löschen entfernt Konto, Trainingsdaten und Bilddateien, Ben bleibt', async () => {
    const response = await call(anna, 'POST', '/api/auth/delete-user', { password: TEST_PASSWORD });
    expect(response.statusCode).toBe(200);

    expect(await count('"user"', 'id', anna.id)).toBe(0);
    for (const table of ['workout', 'workout_set', 'routine', 'personal_record', 'session']) {
      expect(await count(table, 'user_id', anna.id), table).toBe(0);
    }
    expect(await count('exercise', 'owner_id', anna.id)).toBe(0);
    expect(await count('media', 'owner_id', anna.id)).toBe(0);
    expect(await storage.read(mediaId, 'full')).toBeNull();
    expect(await storage.read(mediaId, 'thumb')).toBeNull();

    expect(mailer.lastTo('anna@example.org')?.subject).toBe('Dein Konto wurde gelöscht');
    const audit = await t.admin.query(
      `SELECT 1 FROM audit_log WHERE action = 'konto_geloescht' AND actor_id = $1`,
      [anna.id],
    );
    expect(audit.rowCount).toBe(1);

    expect((await call(anna, 'GET', '/workouts')).statusCode).toBe(401);
    expect(await count('workout', 'user_id', ben.id)).toBe(1);
    expect((await call(ben, 'GET', '/workouts')).json()).toHaveLength(1);
  });
});
