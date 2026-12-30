import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { asUser, createAppDatabase, type DatabaseHandle } from '../../src/db/client.ts';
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

  const USER = '0199aaaa-0000-7000-8000-000000000001';

  /** Die nächste Ausleihe darf weder fremden Nutzer noch offene Transaktion erben. */
  const expectClean = async ({ pool: app }: DatabaseHandle) => {
    const { rows } = await app.query<{ user: string | null; pid: number }>(
      "SELECT current_setting('app.user_id', true) AS user, pg_backend_pid() AS pid",
    );
    expect(rows[0]?.user ?? '').toBe('');
    const state = await t.admin.query('SELECT state FROM pg_stat_activity WHERE pid = $1', [
      rows[0]?.pid,
    ]);
    expect(state.rows).toEqual([{ state: 'idle' }]);
    // Was jetzt geschrieben wird, ist für andere sofort da.
    await app.query('INSERT INTO probe VALUES (1)');
    expect((await t.admin.query('DELETE FROM probe RETURNING n')).rowCount).toBe(1);
  };

  it('hinterlassen nach statement_timeout eine saubere Verbindung', async () => {
    await t.admin.query('CREATE TABLE IF NOT EXISTS probe (n int); GRANT INSERT ON probe TO api');
    const database = pool('api', { statement_timeout: 200 });
    await expect(
      asUser(database.db, USER, (tx) => tx.execute(sql`select pg_sleep(2)`)),
    ).rejects.toThrow();
    await expectClean(database);
  });

  it('brechen keine Transaktion auf der Seite des Clients ab', async () => {
    await t.admin.query('CREATE TABLE IF NOT EXISTS probe (n int); GRANT INSERT ON probe TO api');
    const database = pool('api');
    await database.pool.query('SELECT 1');
    // Die Uhr des Clients vorstellen, während PostgreSQL noch arbeitet.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let result: Promise<string>;
    try {
      result = asUser(database.db, USER, (tx) => tx.execute(sql`select pg_sleep(1)`)).then(
        () => 'ok',
        () => 'abgebrochen',
      );
      for (let running = 0; running === 0;) {
        const found = await t.admin.query(
          "SELECT 1 FROM pg_stat_activity WHERE query = 'select pg_sleep(1)' AND state = 'active'",
        );
        running = found.rowCount ?? 0;
      }
      // Zweimal: erst für die Abfrage, dann für das Rollback dahinter.
      for (let i = 0; i < 2; i += 1) {
        await vi.advanceTimersByTimeAsync(60_000);
      }
    } finally {
      vi.useRealTimers();
    }
    expect(await result).toBe('ok');
    await expectClean(database);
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
