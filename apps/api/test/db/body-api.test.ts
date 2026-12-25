import { HEALTH_DATA_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

interface Json {
  id?: string;
  error?: string;
  deletedMeasurements?: number;
  fields?: { field: string; message: string }[];
}

describe.skipIf(!hasDatabase)('Körpermaße mit Einwilligung', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const anna = { cookie: '', id: '' };
  const ben = { cookie: '', id: '' };

  const call = (
    who: { cookie: string },
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: who.cookie },
    });

  const weight = (value: number, daysAgo = 0) => ({
    metricKey: 'body_weight_kg',
    value,
    measuredAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  });
  const grant = (who: { cookie: string }) =>
    call(who, 'POST', '/consents', {
      purpose: 'health_data',
      version: HEALTH_DATA_CONSENT.version,
    });
  const stored = async (userId: string) =>
    Number(
      (
        await t.admin.query<{ n: string }>(
          'SELECT count(*) AS n FROM body_measurement WHERE user_id = $1',
          [userId],
        )
      ).rows[0]?.n,
    );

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
    // Zum Start ist der Schalter aus (#110), hier geht es um die Funktion selbst.
    await t.admin.query(`UPDATE feature_flag SET enabled = true WHERE key = 'koerpermasse'`);
    Object.assign(anna, await signUpAndIn(app, mailer, 'anna@example.org'));
    Object.assign(ben, await signUpAndIn(app, mailer, 'ben@example.org'));
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('ohne Einwilligung kein Speichern, die Antwort enthält den Einwilligungstext', async () => {
    const response = await call(anna, 'POST', '/body-measurements', weight(80));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ consent: { version: HEALTH_DATA_CONSENT.version } });
    expect(await stored(anna.id)).toBe(0);
  });

  it('auch an der API vorbei verhindert die Datenbank das Speichern ohne Einwilligung', async () => {
    const client = await t.api.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.user_id', $1, true)`, [anna.id]);
      await expect(
        client.query(
          `INSERT INTO body_measurement (user_id, measured_at, metric_key, value)
           VALUES ($1, now(), 'body_weight_kg', 80)`,
          [anna.id],
        ),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('Einwilligung nur in der aktuellen Textversion, zweimal erteilen bleibt eine', async () => {
    const old = await call(anna, 'POST', '/consents', {
      purpose: 'health_data',
      version: '2020-01-01',
    });
    expect(old.statusCode).toBe(400);
    expect((await grant(anna)).statusCode).toBe(201);
    expect((await grant(anna)).statusCode).toBe(201);
    const consents = (await call(anna, 'GET', '/consents')).json() as { purpose: string }[];
    expect(consents.map((entry) => entry.purpose)).toEqual(['health_data']);
  });

  it('speichert, prüft Grenzen und listet neueste zuerst', async () => {
    expect((await call(anna, 'POST', '/body-measurements', weight(81, 7))).statusCode).toBe(201);
    expect((await call(anna, 'POST', '/body-measurements', weight(80))).statusCode).toBe(201);
    const fat = await call(anna, 'POST', '/body-measurements', {
      metricKey: 'body_fat_pct',
      value: 95,
      measuredAt: new Date().toISOString(),
    });
    expect(fat.statusCode).toBe(400);
    expect((fat.json() as Json).fields?.[0]?.field).toBe('value');
    const unknown = await call(anna, 'POST', '/body-measurements', {
      metricKey: 'blutdruck',
      value: 120,
      measuredAt: new Date().toISOString(),
    });
    expect(unknown.statusCode).toBe(400);
    const list = (await call(anna, 'GET', '/body-measurements?metric=body_weight_kg')).json() as {
      value: number;
    }[];
    expect(list.map((entry) => entry.value)).toEqual([80, 81]);
  });

  it('Ben sieht und löscht nichts von Anna (IDOR)', async () => {
    expect((await call(ben, 'GET', '/body-measurements')).json()).toEqual([]);
    const [first] = (await call(anna, 'GET', '/body-measurements')).json() as { id: string }[];
    expect((await call(ben, 'DELETE', `/body-measurements/${first?.id ?? ''}`)).statusCode).toBe(
      404,
    );
    expect(await stored(anna.id)).toBe(2);
  });

  it('einzelnen Wert endgültig löschen', async () => {
    const [first] = (await call(anna, 'GET', '/body-measurements')).json() as { id: string }[];
    expect((await call(anna, 'DELETE', `/body-measurements/${first?.id ?? ''}`)).statusCode).toBe(
      204,
    );
    expect(await stored(anna.id)).toBe(1);
  });

  it('Widerruf löscht alle Körpermaße, danach kein Speichern mehr', async () => {
    const revoked = await call(anna, 'DELETE', '/consents/health_data');
    expect(revoked.statusCode).toBe(200);
    expect((revoked.json() as Json).deletedMeasurements).toBe(1);
    expect(await stored(anna.id)).toBe(0);
    expect((await call(anna, 'GET', '/consents')).json()).toEqual([]);
    expect((await call(anna, 'POST', '/body-measurements', weight(80))).statusCode).toBe(403);
    expect((await call(anna, 'DELETE', '/consents/health_data')).statusCode).toBe(404);
    // Der Widerruf bleibt nachvollziehbar (Rechenschaftspflicht, Art. 7 Abs. 1).
    const { rows } = await t.admin.query<{ revoked_at: Date | null }>(
      `SELECT revoked_at FROM consent WHERE user_id = $1`,
      [anna.id],
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.revoked_at !== null)).toBe(true);
  });

  it('Widerruf klappt auch, wenn die Uhr des Servers zurückgesprungen ist (#132)', async () => {
    expect((await grant(ben)).statusCode).toBe(201);
    // Erteilung scheinbar in der Zukunft, wie nach einer Zeitkorrektur der Server-Uhr.
    await t.admin.query(
      `UPDATE consent SET granted_at = now() + interval '1 hour'
       WHERE user_id = $1 AND purpose = 'health_data' AND revoked_at IS NULL`,
      [ben.id],
    );
    expect((await call(ben, 'DELETE', '/consents/health_data')).statusCode).toBe(200);
    const { rows } = await t.admin.query<{ ok: boolean }>(
      `SELECT revoked_at >= granted_at AS ok FROM consent
       WHERE user_id = $1 AND purpose = 'health_data'`,
      [ben.id],
    );
    expect(rows.every((row) => row.ok)).toBe(true);
  });
});
