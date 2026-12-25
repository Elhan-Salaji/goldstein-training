/** PostgreSQL beendet Verbindungen wie bei einem Neustart: Die API läuft weiter. */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { signUpAndIn } from './session.ts';

describe.skipIf(!hasDatabase)('Verlorene Datenbankverbindungen (#239)', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let cookie = '';
  const config = testConfig();

  const me = () => app.inject({ method: 'GET', url: '/me', headers: { cookie } });
  const terminate = () =>
    t.admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid()`,
    );

  beforeAll(async () => {
    t = await createTestDatabase();
    t.admin.on('error', () => undefined);
    const mailer = new MemoryMailer();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    ({ cookie } = await signUpAndIn(app, mailer, 'pool@example.org'));
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
    await t.drop();
  });

  it('übersteht den Abbruch ruhender Verbindungen und loggt ohne Meldung', async () => {
    let written = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written += String(chunk);
      return true;
    });
    expect(t.api.pool.idleCount).toBeGreaterThan(0);
    await terminate();
    await vi.waitFor(() => expect(written).toContain('Datenbankverbindung verloren'));
    vi.restoreAllMocks();

    expect(written).toContain('57P01');
    expect(written).not.toMatch(/pool@example|password|terminating/);
    expect((await me()).statusCode).toBe(200);
  });

  it('übersteht den Abbruch einer ausgeliehenen Verbindung', async () => {
    const client = await t.api.pool.connect();
    const ended = new Promise((resolve) => client.once('end', resolve));
    await terminate();
    await ended;
    await expect(client.query('SELECT 1')).rejects.toThrow();
    client.release(true);
    expect((await me()).statusCode).toBe(200);
  });
});
