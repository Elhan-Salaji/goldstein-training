/** Echte Routen mit Datenbank: Weder Log noch stdout/stderr zeigen Adressen oder Tokens. */
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

const EMAIL = 'protokoll.person@example.org';

describe.skipIf(!hasDatabase)('Protokoll bei Anmeldung und Passwort-Reset', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const config = testConfig();
  let output = '';
  let cookie = '';

  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, payload, headers: ORIGIN });

  beforeAll(async () => {
    t = await createTestDatabase();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: { level: 'trace', stream: { write: (line: string) => void (output += line) } },
      services: { db: t.api.db, auth, mailer },
    });
    ({ cookie } = await signUpAndIn(app, mailer, EMAIL));
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  beforeEach(() => {
    output = '';
    const collect = (...args: unknown[]) => void (output += args.map(String).join(' '));
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(collect);
    }
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk) => {
        output += String(chunk);
        return true;
      });
    }
  });

  afterEach(() => vi.restoreAllMocks());

  /** Bedingung, die jede neue Zeile ablehnt. PostgreSQL nennt dann die ganze Zeile. */
  const whileBroken = async (table: 'user' | 'session', run: () => Promise<void>) => {
    await t.admin.query(`ALTER TABLE "${table}" ADD CONSTRAINT kaputt CHECK (false) NOT VALID`);
    try {
      await run();
    } finally {
      await t.admin.query(`ALTER TABLE "${table}" DROP CONSTRAINT kaputt`);
    }
  };

  const expectClean = () => {
    expect(output).not.toContain(EMAIL);
    expect(output).not.toContain('neue.person@example.org');
    expect(output).not.toMatch(/params:|Failing row/);
  };

  it('beim Anlegen eines Kontos', async () => {
    await whileBroken('user', async () => {
      const response = await post('/api/auth/sign-up/email', {
        name: 'Neu',
        email: 'neue.person@example.org',
        password: TEST_PASSWORD,
      });
      expect(response.statusCode).toBeGreaterThanOrEqual(400);
    });
    expect(output).toContain('23514');
    expectClean();
  });

  it('beim Anlegen einer Sitzung', async () => {
    await whileBroken('session', async () => {
      const response = await post('/api/auth/sign-in/email', {
        email: EMAIL,
        password: TEST_PASSWORD,
      });
      expect(response.statusCode).toBe(500);
    });
    expect(output).toContain('23514');
    expectClean();
  });

  it('beim Lesen einer Sitzung', async () => {
    const token = decodeURIComponent(cookie.split('=')[1] ?? '').split('.')[0] ?? '';
    expect(token.length).toBeGreaterThan(10);
    await t.admin.query('ALTER TABLE "session" RENAME TO "session_weg"');
    try {
      for (const url of ['/me', '/api/auth/get-session']) {
        const response = await app.inject({ method: 'GET', url, headers: { cookie } });
        expect(response.statusCode).toBe(500);
      }
    } finally {
      await t.admin.query('ALTER TABLE "session_weg" RENAME TO "session"');
    }
    expect(output).toContain('42P01');
    expect(output).not.toContain(token);
    expectClean();
  });

  it('beim Öffnen des Reset-Links', async () => {
    const request = await post('/api/auth/request-password-reset', {
      email: EMAIL,
      redirectTo: 'https://goldsteinpt.de/app/passwort-neu',
    });
    expect(request.statusCode).toBe(200);
    const link = /https?:\/\/\S+/.exec(mailer.lastTo(EMAIL)?.text ?? '')?.[0] ?? '';
    const url = new URL(link);
    const code = url.pathname.split('/').at(-1) ?? '';
    expect(code.length).toBeGreaterThan(10);

    const response = await app.inject({ method: 'GET', url: url.pathname + url.search });
    expect(response.statusCode).toBe(302);
    expect(output).toContain('/api/auth/reset-password/[entfernt]');
    expect(output).not.toContain(code);
    expectClean();
  });

  it('wenn die Mail zum Zurücksetzen scheitert', async () => {
    const send = vi
      .spyOn(mailer, 'send')
      .mockRejectedValue(
        Object.assign(new Error(`550 <${EMAIL}> abgelehnt`), { code: 'EENVELOPE' }),
      );
    await post('/api/auth/request-password-reset', { email: EMAIL });
    expect(send).toHaveBeenCalled();
    expect(output).toContain('EENVELOPE');
    expectClean();
  });
});
