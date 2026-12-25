import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { createAppDatabase, type DatabaseHandle } from '../../src/db/client.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, TEST_PASSWORD } from './session.ts';

describe.skipIf(!hasDatabase)('Zeitlimits der App-Pools', () => {
  let t: TestDatabase;
  const open: DatabaseHandle[] = [];

  const pool = (role: 'api' | 'auth', overrides: object = {}) => {
    const { connectionString } = t.api.pool.options;
    const database = createAppDatabase(connectionString ?? '', {
      options: `-c role=${role}`,
      max: 1,
      ...overrides,
    });
    open.push(database);
    return database;
  };

  beforeAll(async () => {
    t = await createTestDatabase();
  });

  afterAll(async () => {
    for (const database of open) await database.pool.end();
    await t.drop();
  });

  it('gelten mit 5 s Aufbau und 15 s je Abfrage', async () => {
    const { pool: app } = pool('api');
    expect(app.options.connectionTimeoutMillis).toBe(5000);
    expect((await app.query('SHOW statement_timeout')).rows).toEqual([
      { statement_timeout: '15s' },
    ]);
  });

  it('brechen das Warten auf eine Verbindung bei vollem Pool ab', async () => {
    const { pool: app } = pool('api', { connectionTimeoutMillis: 200 });
    const busy = await app.connect();
    await expect(app.query('SELECT 1')).rejects.toThrow(/timeout/i);
    busy.release();
  });

  it('ergeben bei einer hängenden Abfrage 500 ohne Details', async () => {
    const database = pool('auth', { statement_timeout: 200 });
    const config = testConfig();
    const mailer = new MemoryMailer();
    const auth = createAuth({ config, db: database.db, mailer, outbox: inlineOutbox });
    const app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    const lock = await t.admin.connect();
    await lock.query('BEGIN; LOCK TABLE "user"');
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        payload: { email: 'x@example.org', password: TEST_PASSWORD },
        headers: ORIGIN,
      });
      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({ error: 'Interner Fehler' });
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
      await app.close();
    }
  }, 10_000);
});
