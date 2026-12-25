import { type Challenge, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp, ExpiringStore } from '../src/app.ts';
import { createSmtpMailer, type Mailer, MemoryMailer, type SmtpOptions } from '../src/mail.ts';
import { testConfig } from './config.ts';
import { type SmtpBehaviour, startSmtp } from './smtp.ts';

const anfrage = {
  form: 'erstgespraech',
  name: 'Max Muster',
  telefon: '+49 170 1234567',
  email: 'max@example.org',
};

describe('Kontaktformular', () => {
  let app: FastifyInstance;
  let mailer: MemoryMailer;

  /** Holt ein Rätsel und löst es wie der Browser. */
  const altcha = async () => {
    const response = await app.inject({ method: 'GET', url: '/kontakt/challenge' });
    const challenge = response.json() as Challenge;
    const solution = await solveChallenge({ challenge, deriveKey });
    return { challenge, solution };
  };

  const send = async (body: object) =>
    app.inject({ method: 'POST', url: '/kontakt', payload: body });

  beforeEach(async () => {
    mailer = new MemoryMailer();
    app = await buildApp({ config: testConfig(), logger: false, services: { mailer } });
    await app.ready();
  });

  afterEach(() => app.close());

  it('stellt eine gültige Anfrage per Mail zu', async () => {
    const response = await send({ ...anfrage, altcha: await altcha() });
    expect(response.statusCode).toBe(200);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({
      to: 'info@goldsteinpt.de',
      subject: 'Anfrage Erstgespräch: Max Muster',
      replyTo: 'max@example.org',
    });
    expect(mailer.sent[0]?.text).toContain('Telefon: +49 170 1234567');
  });

  it('nennt beim Paket das Trainingsziel', async () => {
    await send({
      ...anfrage,
      form: 'paket',
      trainingsziel: 'Muskelaufbau',
      altcha: await altcha(),
    });
    expect(mailer.sent[0]?.text).toContain('Trainingsziel: Muskelaufbau');
  });

  it('schreibt den Mailtext wie das PHP-Skript, ohne Zustimmungssatz', async () => {
    await send({ ...anfrage, altcha: await altcha() });
    expect(mailer.sent[0]?.text).toBe(
      [
        'Neue Anfrage über das Formular „Erstgespräch“ auf goldsteinpt.de',
        '',
        'Name: Max Muster',
        'Telefon: +49 170 1234567',
        'E-Mail: max@example.org',
        '',
        'Diese Mail ist die einzige Kopie, gespeichert wird nichts.',
      ].join('\n'),
    );
  });

  it('ignoriert ein noch gesendetes Feld einwilligung', async () => {
    const response = await send({ ...anfrage, einwilligung: true, altcha: await altcha() });
    expect(response.statusCode).toBe(200);
    expect(mailer.sent[0]?.text).not.toMatch(/einwillig|zugestimmt/i);
  });

  it('lehnt Zeilenumbrüche in der E-Mail-Adresse ab', async () => {
    const response = await send({
      ...anfrage,
      email: 'max@example.org\r\nBcc: boese@example.org',
      altcha: await altcha(),
    });
    expect(response.statusCode).toBe(400);
    expect(mailer.sent).toEqual([]);
  });

  it('lehnt Anfragen über 8 KB ab', async () => {
    const response = await send({ ...anfrage, name: 'x'.repeat(8192) });
    expect(response.statusCode).toBe(413);
  });

  it('lehnt Anfragen ohne gelöstes Rätsel ab', async () => {
    expect((await send(anfrage)).statusCode).toBe(400);
    const { challenge } = await altcha();
    const falsch = await send({
      ...anfrage,
      altcha: { challenge, solution: { counter: 1, derivedKey: 'ab'.repeat(32) } },
    });
    expect(falsch.statusCode).toBe(400);
    expect(mailer.sent).toEqual([]);
  });

  it('lehnt manipulierte Rätsel ab', async () => {
    const { challenge, solution } = await altcha();
    const leichter = {
      ...challenge,
      parameters: { ...challenge.parameters, cost: 1, keyPrefix: '' },
    };
    const response = await send({ ...anfrage, altcha: { challenge: leichter, solution } });
    expect(response.statusCode).toBe(400);
  });

  it('eine Lösung gilt nur einmal', async () => {
    const solved = await altcha();
    expect((await send({ ...anfrage, altcha: solved })).statusCode).toBe(200);
    expect((await send({ ...anfrage, altcha: solved })).statusCode).toBe(400);
    expect(mailer.sent).toHaveLength(1);
  });

  it('verwirft Anfragen mit gefülltem Honeypot still', async () => {
    const response = await send({
      ...anfrage,
      website: 'http://spam.example',
      altcha: await altcha(),
    });
    expect(response.statusCode).toBe(200);
    expect(mailer.sent).toEqual([]);
  });

  it('prüft die Felder mit denselben Regeln wie die Website', async () => {
    const response = await send({ ...anfrage, telefon: 'abc', altcha: await altcha() });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      fields: expect.arrayContaining([
        { field: 'telefon', message: 'Bitte gib eine gültige Telefonnummer ein.' },
      ]),
    });
    expect(mailer.sent).toEqual([]);
  });

  it('begrenzt Anfragen pro IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      codes.push((await send({ ...anfrage, altcha: await altcha() })).statusCode);
    }
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('hält Angaben mit Umbrüchen in ihrer Zeile', async () => {
    const response = await send({
      ...anfrage,
      name: 'Max\r\nTelefon: 0900 1\u2028E-Mail: x\u2029y\u0000z',
      telefon: '+49 170\n1234567',
      altcha: await altcha(),
    });
    expect(response.statusCode).toBe(200);
    expect(mailer.sent[0]?.text.split('\n')).toEqual([
      'Neue Anfrage über das Formular „Erstgespräch“ auf goldsteinpt.de',
      '',
      'Name: Max Telefon: 0900 1 E-Mail: x y z',
      'Telefon: +49 170 1234567',
      'E-Mail: max@example.org',
      '',
      'Diese Mail ist die einzige Kopie, gespeichert wird nichts.',
    ]);
    expect(mailer.sent[0]?.subject).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
  });

  it('verbietet das Zwischenspeichern der Antworten', async () => {
    const rätsel = await app.inject({ method: 'GET', url: '/kontakt/challenge' });
    expect(rätsel.headers['cache-control']).toBe('no-store');
    const antwort = await send({ ...anfrage, altcha: await altcha() });
    expect(antwort.headers['cache-control']).toBe('no-store');
    expect((await send({})).headers['cache-control']).toBe('no-store');
  });

  it('begrenzt Rätsel auf 30 pro Minute und IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) {
      codes.push((await app.inject({ method: 'GET', url: '/kontakt/challenge' })).statusCode);
    }
    expect(codes).toEqual([...Array<number>(30).fill(200), 429]);
  });
});

describe('Zähler des Formulars', () => {
  const ip = '203.0.113.7';

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('vergisst die IP-Adresse spätestens nach einer Stunde', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const child = vi.spyOn(ExpiringStore.prototype, 'child');
    const app = await buildApp({
      config: testConfig(),
      logger: false,
      services: { mailer: new MemoryMailer() },
    });
    const stores = child.mock.results.map((result) => result.value as ExpiringStore);
    const held = () => stores.flatMap((store) => store.keys());
    const post = () =>
      app.inject({ method: 'POST', url: '/kontakt', remoteAddress: ip, payload: {} });

    await app.inject({ method: 'GET', url: '/kontakt/challenge', remoteAddress: ip });
    for (let i = 0; i < 5; i++) await post();
    expect(held()).toEqual([ip, ip]);

    // Das Fenster der Rätsel endet nach einer Minute.
    vi.advanceTimersByTime(60_000);
    expect(held()).toEqual([ip]);

    // Weitere, abgelehnte Anfragen verlängern die Frist nicht.
    vi.advanceTimersByTime(58 * 60_000);
    expect((await post()).statusCode).toBe(429);
    vi.advanceTimersByTime(60_000 - 1);
    expect(held()).toEqual([ip]);
    vi.advanceTimersByTime(1);
    expect(held()).toEqual([]);

    expect((await post()).statusCode).toBe(400);
    await app.close();
  });

  it('merkt sich höchstens 5000 Schlüssel', () => {
    vi.useFakeTimers();
    const store = new ExpiringStore();
    for (let i = 0; i <= 5000; i++) store.incr(`ip-${i}`, () => undefined, 1000);
    expect(store.keys()).toHaveLength(5000);
    expect(store.keys()).not.toContain('ip-0');
    expect(vi.getTimerCount()).toBe(5000);
  });
});

describe('Versand über SMTP', () => {
  const marker = {
    name: 'Kennwortname Zielperson',
    telefon: '+49 171 9998887',
    email: 'kennwort.zielperson@example.org',
  };
  let cleanup: (() => Promise<unknown>)[] = [];

  afterEach(async () => {
    for (const close of cleanup.reverse()) await close();
    cleanup = [];
  });

  /** App mit echtem SMTP-Mailer gegen die Attrappe, Log in den Speicher. */
  const start = async (behaviour: SmtpBehaviour, options: SmtpOptions = {}) => {
    const smtp = await startSmtp(behaviour);
    const mailer: Mailer = createSmtpMailer(smtp.url, 'noreply@goldsteinpt.de', options);
    let log = '';
    const app = await buildApp({
      config: testConfig(),
      logger: { level: 'trace', stream: { write: (line: string) => void (log += line) } },
      services: { mailer },
    });
    cleanup.push(
      () => smtp.close(),
      () => app.close(),
    );
    const post = async (fields: object = {}) => {
      const challenge = (
        await app.inject({ method: 'GET', url: '/kontakt/challenge' })
      ).json() as Challenge;
      const solution = await solveChallenge({ challenge, deriveKey });
      return app.inject({
        method: 'POST',
        url: '/kontakt',
        payload: { ...anfrage, ...marker, ...fields, altcha: { challenge, solution } },
      });
    };
    return { post, smtp, log: () => log };
  };

  const expectFailure = async (server: Awaited<ReturnType<typeof start>>) => {
    const response = await server.post();
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error:
        'Beim Senden deiner Nachricht ist ein Fehler aufgetreten. Bitte versuche es später erneut.',
    });
    expect(server.log()).toContain('Kontaktanfrage nicht zugestellt');
    for (const value of Object.values(marker)) expect(server.log()).not.toContain(value);
  };

  it('antwortet mit 503, wenn der Server ablehnt, und loggt keine Angaben', async () => {
    const server = await start('reject');
    await expectFailure(server);
    expect(server.log()).toContain('"responseCode":554');
  });

  it('antwortet mit 503, wenn der Server nicht erreichbar ist', async () => {
    const server = await start('accept');
    await server.smtp.close();
    cleanup.shift();
    await expectFailure(server);
  });

  it('bricht nach 10 s ab, wenn der Server nicht grüßt', async () => {
    const server = await start('silent');
    const begin = Date.now();
    await expectFailure(server);
    expect(Date.now() - begin).toBeGreaterThanOrEqual(9_000);
    expect(Date.now() - begin).toBeLessThan(15_000);
  }, 20_000);

  it('bricht ab, wenn der Server nach der Begrüßung schweigt', async () => {
    const server = await start('stall', { timeouts: { socketTimeout: 300 } });
    await expectFailure(server);
    expect(server.log()).toContain('ETIMEDOUT');
  });

  it('lässt keine Kopfzeilen aus den Eingaben in die Mail', async () => {
    const server = await start('accept');
    const response = await server.post({
      name: 'Max\r\nBcc: boese@example.org\nX-Test: 1',
    });
    expect(response.statusCode).toBe(200);
    const [head = ''] = server.smtp.received.message.split('\r\n\r\n');
    expect(head).toContain('Subject: ');
    expect(head).not.toMatch(/^(Bcc|X-Test):/im);
    expect(head).toContain(`Reply-To: ${marker.email}`);
    expect(server.smtp.received.envelope.filter((line) => line.startsWith('RCPT'))).toEqual([
      'RCPT TO:<info@goldsteinpt.de>',
    ]);
  });
});
