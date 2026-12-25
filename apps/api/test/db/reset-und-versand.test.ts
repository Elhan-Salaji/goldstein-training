import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { type MailMessage, type Mailer, MemoryMailer } from '../../src/mail.ts';
import { createOutbox, inlineOutbox, type Outbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, TEST_PASSWORD } from './session.ts';

const APP = 'https://goldsteinpt.de/app';
const SMTP_DELAY_MS = 400;

/** Mailserver, der langsam antwortet oder ausgefallen ist. */
class SlowMailer implements Mailer {
  readonly sent = new MemoryMailer();
  delay = 0;
  down = false;

  async send(message: MailMessage): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, this.delay));
    if (this.down) {
      throw Object.assign(new Error(`abgelehnt: ${message.to} ${message.text}`), {
        code: 'ECONNECTION',
      });
    }
    await this.sent.send(message);
  }
}

describe.skipIf(!hasDatabase)('Links und Versand der Mails', () => {
  let t: TestDatabase;
  const apps: FastifyInstance[] = [];
  const config = testConfig();

  const start = async (outbox: Outbox) => {
    const mailer = new SlowMailer();
    const auth = createAuth({ config, db: t.auth.db, mailer, rateLimit: false, outbox });
    const app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    apps.push(app);
    const post = (url: string, payload: object, ip = '192.0.2.1') =>
      app.inject({
        method: 'POST',
        url: `/api/auth${url}`,
        payload,
        headers: ORIGIN,
        remoteAddress: ip,
      });
    const signUp = (email: string, extra: object = {}) =>
      post('/sign-up/email', { name: 'Frieda', email, password: TEST_PASSWORD, ...extra });
    const reset = (email: string, extra: object = {}) =>
      post('/request-password-reset', { email, ...extra });
    const to = (email: string) => mailer.sent.sent.filter((mail) => mail.to === email);
    return { app, mailer, post, signUp, reset, to };
  };

  const linkIn = (mail: MailMessage | undefined): URL =>
    new URL(/https?:\/\/\S+/.exec(mail?.text ?? '')?.[0] ?? '');

  beforeAll(async () => {
    t = await createTestDatabase();
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    for (const app of apps) await app.close();
    await t.drop();
  });

  describe('Ziel des Links', () => {
    it.each([
      {},
      { redirectTo: '/' },
      { redirectTo: 'https://goldsteinpt.de/Ruf-0900' },
      { redirectTo: '' },
    ])('führt beim Zurücksetzen immer in die App: %j', async (extra) => {
      const { app, signUp, reset, to } = await start(inlineOutbox);
      const email = `ziel${String(apps.length)}@example.org`;
      await signUp(email);
      await reset(email, extra);
      const link = linkIn(to(email).at(-1));
      expect(link.searchParams.get('callbackURL')).toBe(`${APP}/passwort-neu`);
      const response = await app.inject({ method: 'GET', url: link.pathname + link.search });
      expect(response.headers.location).toMatch(
        /^https:\/\/goldsteinpt\.de\/app\/passwort-neu\?token=\w+$/,
      );
    });

    it('legt ihn auch in jeder Bestätigungsmail fest', async () => {
      const { post, signUp, to } = await start(inlineOutbox);
      const email = 'pfad@example.org';
      const callbackURL = '/Ruf-0900-123';
      await signUp(email, { callbackURL });
      await post('/send-verification-email', { email, callbackURL });
      await post('/sign-in/email', { email, password: TEST_PASSWORD, callbackURL });
      expect(to(email)).toHaveLength(3);
      for (const mail of to(email)) {
        expect(mail.text).not.toContain('Ruf-0900');
        expect(linkIn(mail).searchParams.get('callbackURL')).toBe(`${APP}/e-mail-bestaetigt`);
      }
    });

    it('nennt in der Bestätigungsmail Löschfrist und Datenschutz', async () => {
      const { signUp, to } = await start(inlineOutbox);
      await signUp('frist@example.org');
      expect(to('frist@example.org')[0]?.text).toContain(
        'Wenn du dich nicht registriert hast, hat jemand anderes deine Adresse angegeben. Ignoriere diese Mail dann, wir löschen das Konto nach sieben Tagen. Mehr zum Datenschutz: https://goldsteinpt.de/datenschutzerklarung/\n',
      );
    });
  });

  describe('Antwortzeit', () => {
    it('hängt weder vom Konto noch vom Mail-Limit oder Mailserver ab', async () => {
      const outbox = createOutbox();
      const { mailer, signUp, reset, post, to } = await start(outbox);
      mailer.delay = SMTP_DELAY_MS;
      const time = async (request: () => Promise<{ statusCode: number }>) => {
        const before = performance.now();
        expect((await request()).statusCode).toBe(200);
        return Math.round(performance.now() - before);
      };
      const email = 'zeit@example.org';
      const times = {
        signUpNeu: await time(() => signUp(email)),
        signUpBekannt: await time(() => signUp(email)),
        signUpUeberLimit: 0,
        resetBekannt: await time(() => reset(email)),
        resetUnbekannt: await time(() => reset('niemand@example.org')),
        resetUeberLimit: 0,
      };
      for (let i = 0; i < 3; i += 1) {
        await signUp(email);
        await reset(email);
      }
      times.signUpUeberLimit = await time(() => signUp(email));
      times.resetUeberLimit = await time(() => reset(email));
      // Auch beim Anmelden mit unbestätigter Adresse wartet niemand auf die Mail.
      const signIn = performance.now();
      await post('/sign-in/email', { email, password: TEST_PASSWORD });
      expect(performance.now() - signIn).toBeLessThan(SMTP_DELAY_MS);
      process.stdout.write(`Antwortzeiten in ms: ${JSON.stringify(times)}\n`);
      for (const value of Object.values(times)) expect(value).toBeLessThan(SMTP_DELAY_MS - 100);
      await outbox.idle(5000);
      expect(to(email).length).toBeGreaterThan(0);
    });
  });

  describe('Gescheiterter Versand', () => {
    it('zählt nicht gegen die Grenze und steht ohne Adresse und Link im Log', async () => {
      const outbox = createOutbox();
      const { mailer, signUp, reset, to } = await start(outbox);
      const email = 'ausfall@example.org';
      await signUp(email);
      await outbox.idle(5000);
      mailer.down = true;
      let output = '';
      vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
        output += String(chunk);
        return true;
      });
      for (let i = 0; i < 5; i += 1) expect((await reset(email)).statusCode).toBe(200);
      await outbox.idle(5000);
      expect(output).toContain('"msg":"Mail nicht versendet","code":"ECONNECTION"');
      expect(output).not.toMatch(/ausfall|token|https?:/);
      mailer.down = false;
      for (let i = 0; i < 5; i += 1) await reset(email);
      await outbox.idle(5000);
      expect(to(email).filter((mail) => mail.subject === 'Passwort zurücksetzen')).toHaveLength(3);
      const { rows } = await t.admin.query<{ count: number }>(
        "SELECT count FROM rate_limit WHERE key LIKE 'mail:passwort:%'",
      );
      expect(rows.every((row) => row.count >= 0 && row.count <= 3)).toBe(true);
    });
  });

  describe('Varianten derselben Adresse', () => {
    it('zählt +Zusätze zusammen und stellt an die genannte Adresse zu', async () => {
      const { signUp, reset, to } = await start(inlineOutbox);
      for (const email of ['max+a@example.org', 'max+b@example.org', 'ma.x@example.org']) {
        await signUp(email);
      }
      await signUp('max@example.org');
      await signUp('max+c@example.org');
      for (const email of ['max+a@example.org', 'max+b@example.org', 'ma.x@example.org']) {
        expect(to(email)).toHaveLength(1);
      }
      expect(to('max+c@example.org')).toHaveLength(0);
      expect(to('max@example.org')).toHaveLength(1);
      for (let i = 0; i < 4; i += 1)
        await reset(i % 2 === 0 ? 'max+a@example.org' : 'max@example.org');
      const resets = [...to('max+a@example.org'), ...to('max@example.org')].filter(
        (mail) => mail.subject === 'Passwort zurücksetzen',
      );
      expect(resets).toHaveLength(3);
    });
  });
});
