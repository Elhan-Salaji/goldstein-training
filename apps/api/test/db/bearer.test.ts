import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { signUpAndIn, TEST_PASSWORD } from './session.ts';

/** Anmeldung der Handy-App: ohne Origin und ohne Cookie, Token im Header (#83). */
describe.skipIf(!hasDatabase)('Anmeldung mit Bearer-Token', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  let token = '';

  const signIn = (password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      payload: { email: 'nora@example.org', password },
    });
  const me = (authorization: string) =>
    app.inject({ method: 'GET', url: '/me', headers: { authorization } });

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
    await signUpAndIn(app, mailer, 'nora@example.org');
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('Anmeldung ohne Origin liefert ein signiertes Token im Header', async () => {
    const response = await signIn(TEST_PASSWORD);
    expect(response.statusCode).toBe(200);
    token = String(response.headers['set-auth-token'] ?? '');
    expect(token).toMatch(/^[^.]+\..+$/);
    expect((await me(`Bearer ${token}`)).json()).toMatchObject({ email: 'nora@example.org' });
  });

  it('falsches Passwort gibt kein Token', async () => {
    const response = await signIn('falsch-falsch-falsch');
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-auth-token']).toBeUndefined();
  });

  it('unsignierte oder veränderte Tokens zählen nicht', async () => {
    const [raw] = token.split('.');
    expect((await me(`Bearer ${raw ?? ''}`)).statusCode).toBe(401);
    expect((await me(`Bearer ${token}x`)).statusCode).toBe(401);
    expect((await me('Bearer ')).statusCode).toBe(401);
  });

  it('Abmelden widerruft das Token', async () => {
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(out.statusCode).toBe(200);
    expect((await me(`Bearer ${token}`)).statusCode).toBe(401);
  });
});
