import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MailError, type MailMessage, type Mailer, MemoryMailer } from '../../src/mail.ts';
import { createOutbox, inlineOutbox, type Outbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

const APP = 'https://goldsteinpt.de/app';
const SMTP_DELAY_MS = 400;

/** Mailserver, der langsam antwortet oder ausgefallen ist. */
class SlowMailer implements Mailer {
  readonly sent = new MemoryMailer();
  delay = 0;
  down = false;
  failure: object = { code: 'ECONNECTION', responseCode: 451 };

  async send(message: MailMessage): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, this.delay));
    if (this.down) {
      const cause = new Error(`abgelehnt: ${message.to} ${message.text}`);
      throw new MailError(Object.assign(cause, this.failure));
    }
    await this.sent.send(message);
  }
}

describe.skipIf(!hasDatabase)('Links und Versand der Mails', () => {
  let t: TestDatabase;
  const apps: FastifyInstance[] = [];
  const config = testConfig();

  const start = async (outbox: Outbox, rateLimit = false, settings = config) => {
    const mailer = new SlowMailer();
    const auth = createAuth({ config: settings, db: t.auth.db, mailer, rateLimit, outbox });
    const app = await buildApp({
      config: settings,
      logger: false,
      services: { db: t.api.db, auth, mailer },
    });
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

  describe('Unklarer Ausgang', () => {
    it('zählt nicht zurück, wenn der Server die Mail haben könnte', async () => {
      const outbox = createOutbox();
      const { mailer, signUp, reset } = await start(outbox);
      const email = 'unklar@example.org';
      await signUp(email);
      await outbox.idle(5000);
      mailer.down = true;
      mailer.failure = { code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' };
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      const send = vi.spyOn(mailer, 'send');
      for (let i = 0; i < 6; i += 1) await reset(email);
      await outbox.idle(5000);
      expect(send).toHaveBeenCalledTimes(3);
    });
  });

  describe('Varianten derselben Adresse', () => {
    const resets = async (spellings: string[]) => {
      const { signUp, reset, to } = await start(inlineOutbox);
      for (const email of new Set(spellings)) await signUp(email);
      for (const email of spellings) await reset(email);
      return (email: string) =>
        to(email).filter((mail) => mail.subject === 'Passwort zurücksetzen').length;
    };

    it('teilt einen Zähler für alle +Zusätze und stellt an die genannte Adresse zu', async () => {
      const count = await resets([
        'max+a@example.org',
        'max+b@example.org',
        'max+c@example.org',
        'max+d@example.org',
        'max+d@example.org',
        'max@example.org',
      ]);
      expect(['a', 'b', 'c', 'd'].map((tag) => count(`max+${tag}@example.org`))).toEqual([
        1, 1, 1, 0,
      ]);
      // Die Grundadresse bleibt frei.
      expect(count('max@example.org')).toBe(1);
    });

    it('lässt +Zusätze frei, wenn die Grundadresse an der Grenze ist', async () => {
      const count = await resets([
        'eva@example.org',
        'eva@example.org',
        'eva@example.org',
        'eva@example.org',
        'eva+x@example.org',
      ]);
      expect(count('eva@example.org')).toBe(3);
      expect(count('eva+x@example.org')).toBe(1);
    });

    it('zählt Varianten mit Punkten einzeln', async () => {
      const count = await resets([
        'o.t@example.org',
        'o.t@example.org',
        'o.t@example.org',
        'ot@example.org',
      ]);
      expect(count('ot@example.org')).toBe(1);
    });
  });

  describe('Registrierung je IP', () => {
    const codes = async (settings: ReturnType<typeof testConfig>, ip: string) => {
      const { post } = await start(inlineOutbox, true, settings);
      const result = [];
      for (let i = 0; i < 7; i += 1) {
        const body = {
          name: 'Test',
          email: `${ip}-${String(i)}@example.org`,
          password: TEST_PASSWORD,
        };
        result.push((await post('/sign-up/email', body, ip)).statusCode);
      }
      return result;
    };

    it('antwortet über dem Limit auf Deutsch', async () => {
      const { post } = await start(inlineOutbox, true, config);
      let last = await post('/sign-up/email', {}, '192.0.2.11');
      for (let i = 0; i < 6; i += 1) last = await post('/sign-up/email', {}, '192.0.2.11');
      expect(last.statusCode).toBe(429);
      expect(last.json()).toEqual({ message: 'Zu viele Anfragen. Bitte warte kurz.' });
      expect(Number(last.headers['x-retry-after'])).toBeGreaterThan(0);
    });

    it('erlaubt 5 je Minute', async () => {
      expect(await codes(config, '192.0.2.9')).toEqual([200, 200, 200, 200, 200, 429, 429]);
    });

    it('nimmt den Wert aus der Konfiguration', async () => {
      const settings = testConfig({ SIGN_UP_LIMIT_PER_MINUTE: '6' });
      expect(await codes(settings, '192.0.2.10')).toEqual([200, 200, 200, 200, 200, 200, 429]);
    });
  });

  describe('Flut von Registrierungen', () => {
    it('verdrängt das Zurücksetzen des Passworts nicht', async () => {
      const outbox = createOutbox({ concurrency: 2, capacity: 3 });
      const { mailer, signUp, reset, to } = await start(outbox);
      const email = 'flut@example.org';
      await signUp(email);
      await outbox.idle(5000);
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      mailer.delay = SMTP_DELAY_MS;
      for (let i = 0; i < 8; i += 1) await signUp(`flut-${String(i)}@example.org`);
      expect((await reset(email)).statusCode).toBe(200);
      await outbox.idle(5000);
      expect(to(email).map((mail) => mail.subject)).toContain('Passwort zurücksetzen');
      // Die Flut selbst wurde begrenzt, die Schlange war also wirklich voll.
      expect(to('flut-7@example.org')).toHaveLength(0);
    });
  });

  describe('Flut von Mails mit Vorrang', () => {
    it('mit den Vorgaben geht ein echter Reset nach 160 wartenden nicht verloren', async () => {
      const outbox = createOutbox();
      const { signUp, reset, to } = await start(outbox);
      const email = 'echt@example.org';
      await signUp(email);
      await outbox.idle(5000);
      // 160 Resets für bekannte Adressen bei hängendem Mailserver.
      let release!: () => void;
      const hanging = new Promise<void>((resolve) => (release = resolve));
      for (let i = 0; i < 160; i += 1) await outbox.run(() => hanging, { priority: true });
      expect((await reset(email)).statusCode).toBe(200);
      release();
      await outbox.idle(5000);
      expect(to(email).map((mail) => mail.subject)).toContain('Passwort zurücksetzen');
    });
  });

  describe('Registrierung mit Bild', () => {
    it('verwirft image, statt es zu speichern oder zurückzugeben', async () => {
      const { signUp } = await start(inlineOutbox);
      const image = 'https://boese.example/x.png';
      for (let i = 0; i < 2; i += 1) {
        const response = await signUp('mitbild@example.org', { image });
        expect(response.statusCode).toBe(200);
        expect(response.body).not.toContain('boese.example');
      }
      const { rows } = await t.admin.query<{ image: string | null }>(
        'SELECT image FROM "user" WHERE email = $1',
        ['mitbild@example.org'],
      );
      expect(rows).toEqual([{ image: null }]);
    });
  });

  describe('Sperre nach falschen Zwei-Faktor-Codes', () => {
    it('behält Status und Code, an denen die App sie erkennt', async () => {
      const { app, mailer, post } = await start(inlineOutbox);
      const email = 'zweifaktor@example.org';
      const { cookie } = await signUpAndIn(app, mailer.sent, email);
      const enabled = await app.inject({
        method: 'POST',
        url: '/api/auth/two-factor/enable',
        payload: { password: TEST_PASSWORD },
        headers: { ...ORIGIN, cookie },
      });
      expect(enabled.statusCode).toBe(200);
      // Ohne gültigen Code freischalten, es geht hier nur um falsche.
      await t.admin.query('UPDATE "user" SET two_factor_enabled = true WHERE email = $1', [email]);
      await t.admin.query(
        'UPDATE two_factor SET verified = true WHERE user_id = (SELECT id FROM "user" WHERE email = $1)',
        [email],
      );
      const challenge = async () => {
        const response = await post('/sign-in/email', { email, password: TEST_PASSWORD });
        return [response.headers['set-cookie'] ?? []]
          .flat()
          .map((value) => value.split(';')[0])
          .join('; ');
      };
      const wrongCode = (pending: string) =>
        app.inject({
          method: 'POST',
          url: '/api/auth/two-factor/verify-totp',
          payload: { code: '000000' },
          headers: { ...ORIGIN, cookie: pending },
        });
      // Je Anmeldung fünf Versuche, nach zehn Fehlern ist das Konto gesperrt.
      let pending = '';
      for (let i = 0; i < 10; i += 1) {
        if (i % 5 === 0) pending = await challenge();
        expect((await wrongCode(pending)).statusCode).toBe(401);
      }
      const locked = await wrongCode(await challenge());
      expect(locked.statusCode).toBe(429);
      expect(locked.json()).toMatchObject({ code: 'ACCOUNT_TEMPORARILY_LOCKED' });
    });
  });

  describe('Änderung des Kontos', () => {
    it('lässt nur den Namen zu', async () => {
      const { app, mailer } = await start(inlineOutbox);
      const { cookie } = await signUpAndIn(app, mailer.sent, 'bild@example.org');
      const update = (payload: object) =>
        app.inject({
          method: 'POST',
          url: '/api/auth/update-user',
          payload,
          headers: { ...ORIGIN, cookie },
        });
      for (const payload of [
        { image: 'https://boese.example/x.png' },
        { name: 'Neu', image: 'javascript:alert(1)' },
      ]) {
        expect((await update(payload)).json()).toMatchObject({ code: 'FIELD_NOT_ALLOWED' });
      }
      expect((await update({ name: 'Neu' })).statusCode).toBe(200);
      const { rows } = await t.admin.query<{ name: string; image: string | null }>(
        'SELECT name, image FROM "user" WHERE email = $1',
        ['bild@example.org'],
      );
      expect(rows).toEqual([{ name: 'Neu', image: null }]);
    });
  });
});
