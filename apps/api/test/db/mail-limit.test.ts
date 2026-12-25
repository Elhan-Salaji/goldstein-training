import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { type Auth, CLIENT_IP_HEADER, createAuth } from '../../src/auth/auth.ts';
import { MAIL_WINDOW_MS } from '../../src/auth/mail-limit.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, TEST_PASSWORD } from './session.ts';

const VERIFY = 'Bitte bestätige deine E-Mail-Adresse';
const EXISTS = 'Du hast schon ein Konto';
const RESET = 'Passwort zurücksetzen';

describe.skipIf(!hasDatabase)('Mails an fremde Adressen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let auth: Auth;
  const mailer = new MemoryMailer();
  const config = testConfig();

  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/auth${url}`, payload, headers: ORIGIN });
  const signUp = (email: string, name = 'Frieda') =>
    post('/sign-up/email', { name, email, password: TEST_PASSWORD });
  const reset = (email: string) => post('/request-password-reset', { email });
  const resend = (email: string) => post('/send-verification-email', { email });
  const mails = (email: string, subject: string) =>
    mailer.sent.filter((mail) => mail.to === email && mail.subject === subject);
  const verify = (email: string) =>
    t.admin.query('UPDATE "user" SET email_verified = true WHERE email = $1', [email]);
  const counters = async () =>
    (
      await t.admin.query<{ key: string; count: number; last_request: string }>(
        "SELECT key, count, last_request FROM rate_limit WHERE key LIKE 'mail:%' ORDER BY key",
      )
    ).rows;

  beforeAll(async () => {
    t = await createTestDatabase();
    auth = createAuth({ config, db: t.auth.db, mailer, rateLimit: false, outbox: inlineOutbox });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe('Anrede', () => {
    it('nennt an unbestätigte Adressen keinen Namen', async () => {
      const email = 'offen@example.org';
      await signUp(email);
      await signUp(email);
      await reset(email);
      for (const subject of [VERIFY, EXISTS, RESET]) {
        const [mail] = mails(email, subject);
        expect(mail?.text).toMatch(/^Hallo,\n/);
        expect(mail?.text).not.toContain('Frieda');
      }
    });

    it('nennt ihn an bestätigte Konten', async () => {
      const email = 'fest@example.org';
      await signUp(email);
      await verify(email);
      await signUp(email);
      await reset(email);
      for (const subject of [EXISTS, RESET]) {
        expect(mails(email, subject)[0]?.text).toMatch(/^Hallo Frieda,\n/);
      }
    });

    // Über die API geht an bestätigte Konten keine Bestätigung, deshalb direkt.
    it('nennt ihn auch in der Bestätigungsmail eines bestätigten Kontos', async () => {
      const email = 'direkt@example.org';
      const now = new Date();
      await auth.options.emailVerification.sendVerificationEmail({
        user: {
          id: 'x',
          email,
          name: 'Frieda',
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
        url: 'https://api.example.org/pruefen',
        token: 'x',
      });
      expect(mails(email, VERIFY)[0]?.text).toMatch(/^Hallo Frieda,\n/);
    });
  });

  describe('Höchstzahl je Adresse', () => {
    it('schickt höchstens 3 Bestätigungen und antwortet weiter gleich', async () => {
      const email = 'flut@example.org';
      await signUp(email);
      const responses = [];
      for (let i = 0; i < 5; i += 1) responses.push(await resend(email));
      expect(mails(email, VERIFY)).toHaveLength(3);
      for (const response of responses) {
        expect(response.statusCode).toBe(200);
        expect(response.body).toBe(responses[0]?.body);
      }
    });

    it('schickt höchstens 3 Hinweise, ohne sich in der Antwort zu verraten', async () => {
      const email = 'doppelt@example.org';
      await signUp(email);
      const responses = [];
      for (let i = 0; i < 5; i += 1) responses.push(await signUp(email));
      expect(mails(email, EXISTS)).toHaveLength(3);
      const fresh = await signUp('ganz.neu@example.org');
      for (const response of responses) {
        expect(response.statusCode).toBe(fresh.statusCode);
        expect(Object.keys(response.json<object>())).toEqual(Object.keys(fresh.json<object>()));
      }
    });

    it('zählt je Art getrennt: Hinweise sperren das Zurücksetzen nicht', async () => {
      await reset('doppelt@example.org');
      expect(mails('doppelt@example.org', RESET)).toHaveLength(1);
    });

    it('hält die Grenze auch bei gleichzeitigen Anfragen und anderer Schreibweise', async () => {
      const email = 'gleich@example.org';
      await signUp(email);
      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, i) => reset(i % 2 === 0 ? email : 'Gleich@Example.org')),
      );
      expect(mails(email, RESET)).toHaveLength(3);
      for (const response of responses) expect(response.body).toBe(responses[0]?.body);
    });

    it('speichert keine Adresse', async () => {
      const rows = await counters();
      expect(rows.length).toBeGreaterThan(0);
      for (const { key } of rows) {
        expect(key).toMatch(/^mail:(bestaetigung|konto-vorhanden|passwort):[0-9a-f]{32}$/);
      }
    });

    it('öffnet nach einer Stunde ein neues Fenster', async () => {
      const email = 'spaeter@example.org';
      await signUp(email);
      for (let i = 0; i < 4; i += 1) await reset(email);
      expect(mails(email, RESET)).toHaveLength(3);
      await t.admin.query("UPDATE rate_limit SET last_request = $1 WHERE key LIKE 'mail:%'", [
        Date.now() - 1,
      ]);
      const before = Date.now();
      await reset(email);
      expect(mails(email, RESET)).toHaveLength(4);
      const fresh = (await counters()).filter((row) => Number(row.last_request) > before);
      expect(fresh).toHaveLength(1);
      expect(fresh[0]?.count).toBe(1);
      expect(Number(fresh[0]?.last_request)).toBeGreaterThanOrEqual(before + MAIL_WINDOW_MS);
    });

    it('wird nach einem Tag vom Aufräumen gelöscht', async () => {
      await t.admin.query("UPDATE rate_limit SET last_request = $1 WHERE key LIKE 'mail:%'", [
        Date.now() - 25 * 60 * 60 * 1000,
      ]);
      await t.admin.query('SELECT app.aufraeumen()');
      expect(await counters()).toEqual([]);
    });

    it('übersteht das Aufräumen von Better Auth', async () => {
      const limited = await buildApp({
        config,
        logger: false,
        services: {
          db: t.api.db,
          auth: createAuth({ config, db: t.auth.db, mailer, outbox: inlineOutbox }),
          mailer,
        },
      });
      const request = () =>
        limited.inject({
          method: 'POST',
          url: '/api/auth/request-password-reset',
          payload: { email: 'flut@example.org' },
          headers: { ...ORIGIN, [CLIENT_IP_HEADER]: '192.0.2.7' },
        });
      await request();
      // Eine halbe Stunde später: Better Auth öffnet für die IP ein neues
      // Fenster und löscht dabei alles, was älter als sein längstes Fenster ist.
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + MAIL_WINDOW_MS / 2 });
      try {
        await t.admin.query(
          "INSERT INTO rate_limit (key, count, last_request) VALUES ('alt|/x', 1, 0)",
        );
        await request();
      } finally {
        vi.useRealTimers();
      }
      const old = await t.admin.query("SELECT 1 FROM rate_limit WHERE key = 'alt|/x'");
      expect(old.rowCount).toBe(0);
      expect((await counters()).map((row) => row.count)).toEqual([2]);
      await limited.close();
    });
  });
});
