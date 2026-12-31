import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import { DrizzleQueryError } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { requiresStartTls } from '../src/config.ts';
import { authLog, loggableError } from '../src/log.ts';
import { createMailer, createSmtpMailer, MailError } from '../src/mail.ts';
import { startMaintenance } from '../src/maintenance.ts';
import { testConfig, testEnv } from './config.ts';
import { startSmtp } from './smtp.ts';

const dbError = () =>
  new DrizzleQueryError(
    'insert into "session" ("token") values ($1)',
    ['geheimes-token', 'person@example.org'],
    Object.assign(new Error('duplicate key geheimes-token'), {
      severity: 'ERROR',
      code: '23505',
      detail: 'Key (email)=(person@example.org) already exists.',
    }),
  );

const SECRETS = /geheim|person@example/;

describe('Adressen im Log', () => {
  it('lässt Codes und Tokens weg, auch bei 404, 500 und im referer', async () => {
    let log = '';
    const app = await buildApp({
      config: testConfig(),
      logger: { level: 'trace', stream: { write: (line: string) => void (log += line) } },
    });
    app.get('/api/auth/reset-password/:token', () => {
      throw new Error('kaputt bei /api/auth/verify-email?token=geheim-fehler');
    });
    for (const url of [
      '/api/auth/reset-password/geheimcode?callbackURL=geheim-ziel',
      '/api/auth/reset-password/geheimcode/mehr',
      '/API/AUTH/RESET-PASSWORD/geheimcode',
      '//api/auth/reset-password//geheimcode',
      '/api/auth/verify-email?token=geheim-token&callbackURL=%2F%3Ft%3Dgeheim',
      '/api/auth/delete-user/callback?token=geheim-loeschen',
      '/gibt-es-nicht?code=geheim-code',
    ]) {
      await app.inject({
        method: 'GET',
        url,
        headers: { referer: 'https://goldsteinpt.de/?token=geheim-referer' },
      });
    }
    await app.close();

    expect(log).toContain('/api/auth/reset-password/[entfernt]');
    expect(log).toContain('Unerwarteter Fehler');
    expect(log).not.toMatch(/geheim/i);
  });
});

describe('Fehler im Log', () => {
  afterEach(() => vi.restoreAllMocks());

  it('bereinigt cause-Ketten und gesammelte Fehler', () => {
    const wrapped = new Error('Sitzung für geheimes-token', {
      cause: new AggregateError(
        [dbError(), new Error('params: geheim')],
        'person@example.org geheim',
      ),
    });
    const logged = JSON.stringify(loggableError(wrapped));
    expect(logged).not.toMatch(SECRETS);
    expect(logged).toContain('"code":"23505"');
    expect(logged).toContain('values ($1)');
    expect(logged).toContain('log.test.ts');
  });

  it('behält Meldungen ohne Datenbankbezug, aber ohne Adressen und Query', () => {
    const logged = JSON.stringify(
      loggableError(new Error('Nicht gefunden: person@example.org /x?token=geheim')),
    );
    expect(logged).toContain('Nicht gefunden');
    expect(logged).not.toMatch(SECRETS);
  });

  it('bereinigt, was Better Auth meldet', () => {
    const lines: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
      lines.push(String(line));
      return true;
    });
    authLog('error', 'Failed to create user', dbError());
    authLog('error', dbError().message);
    authLog('error', 'Invalid callbackURL: https://x.example/?token=geheim');
    authLog('warn', 'Sign up for person@example.org', { email: 'person@example.org' });
    expect(lines).toHaveLength(4);
    expect(lines.join('\n')).not.toMatch(SECRETS);
    expect(lines[0]).toContain('Failed to create user');
    expect(lines[0]).toContain('"code":"23505"');
  });

  it('loggt beim Aufräumen keine Parameter', async () => {
    let logged = '';
    const log = { error: (fields: object) => void (logged += JSON.stringify(fields)) };
    const db = { execute: () => Promise.reject(dbError()) };
    const stop = startMaintenance(db as never, db as never, log as never);
    await vi.waitFor(() => expect(logged).not.toBe(''));
    stop();
    expect(logged).not.toMatch(SECRETS);
  });
});

describe('Versand', () => {
  const mail = { to: 'person@example.org', subject: 'Test', text: 'Test' };

  it('gibt Fehler ohne Adressen und Serverantwort weiter', async () => {
    const smtp = await startSmtp('reject');
    const mailer = createSmtpMailer(smtp.url, 'noreply@goldsteinpt.de');
    const error = await mailer.send(mail).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    await smtp.close();
    expect(error).toBeInstanceOf(MailError);
    expect(error).toMatchObject({ responseCode: 554, code: 'EMESSAGE' });
    expect(JSON.stringify(loggableError(error))).not.toMatch(/person|abgelehnt/);
  });

  it('bricht nach der Gesamtfrist ab und schließt die Verbindung', async () => {
    const smtp = await startSmtp('trickle');
    const mailer = createSmtpMailer(smtp.url, 'noreply@goldsteinpt.de', {
      timeouts: { socketTimeout: 1000 },
      deadlineMs: 500,
    });
    const begin = Date.now();
    await expect(mailer.send(mail)).rejects.toBeInstanceOf(MailError);
    expect(Date.now() - begin).toBeLessThan(2000);
    // nodemailer zerstört den Socket spätestens 5 s nach seinem Ende.
    await smtp.closed;
    await smtp.close();
  }, 10_000);

  it('bricht mit den Vorgaben nach 20 s Stille ab', async () => {
    const smtp = await startSmtp('stall');
    const mailer = createSmtpMailer(smtp.url, 'noreply@goldsteinpt.de');
    const begin = Date.now();
    // ETIMEDOUT kommt vom Socket, die Gesamtfrist meldet einen anderen Code.
    await expect(mailer.send(mail)).rejects.toMatchObject({ code: 'ETIMEDOUT' });
    expect(Date.now() - begin).toBeGreaterThanOrEqual(19_000);
    expect(Date.now() - begin).toBeLessThan(30_000);
    await smtp.close();
  }, 40_000);

  it('sendet mit requireTLS nichts über eine unverschlüsselte Verbindung', async () => {
    const smtp = await startSmtp('accept');
    const mailer = createSmtpMailer(smtp.url, 'noreply@goldsteinpt.de', { requireTLS: true });
    await expect(mailer.send(mail)).rejects.toMatchObject({ code: 'ETLS' });
    expect(smtp.received).toEqual({ envelope: [], message: '' });
    await smtp.close();
  });
});

describe('WEB_APP_URL', () => {
  it('muss zu WEB_ORIGINS gehören', () => {
    expect(testConfig({ WEB_APP_URL: 'https://goldsteinpt.de/app' }).WEB_APP_URL).toBeDefined();
    expect(() => testConfig({ WEB_APP_URL: 'https://boese.example/app' })).toThrow(/WEB_APP_URL/);
  });
});

describe('Adressen der Web-App in Produktion', () => {
  const production = (overrides: Record<string, string>) =>
    testConfig({ NODE_ENV: 'production', SMTP_URL: 'smtps://u:p@mail.example:465', ...overrides });

  it.each([
    'http://goldsteinpt.de',
    'https://localhost',
    'https://app.localhost:8443',
    'https://127.0.0.1',
    'https://[::1]',
    'https://goldsteinpt.de,http://localhost:8081',
  ])('startet nicht mit WEB_ORIGINS=%s', (value) => {
    expect(() => production({ WEB_ORIGINS: value })).toThrow(/WEB_ORIGINS$/);
  });

  it('prüft auch WEB_APP_URL', () => {
    expect(() => production({ WEB_APP_URL: 'http://goldsteinpt.de/app' })).toThrow(/WEB_APP_URL/);
    expect(production({ WEB_APP_URL: 'https://goldsteinpt.de/app' }).WEB_APP_URL).toBeDefined();
  });

  it('begrenzt die Registrierungen je Minute auf höchstens 10', () => {
    expect(production({ SIGN_UP_LIMIT_PER_MINUTE: '10' }).SIGN_UP_LIMIT_PER_MINUTE).toBe(10);
    expect(() => production({ SIGN_UP_LIMIT_PER_MINUTE: '11' })).toThrow(/SIGN_UP_LIMIT/);
    expect(testConfig().SIGN_UP_LIMIT_PER_MINUTE).toBe(5);
  });
});

describe('SMTP_URL in Produktion', () => {
  const production = (url: string) => testConfig({ NODE_ENV: 'production', SMTP_URL: url });

  it.each([
    ['smtps://user:pw@smtp.hostinger.com:465', false],
    ['smtp://user:pw@smtp.hostinger.com:587', true],
    ['smtp://10.0.0.5:25', true],
    ['smtp://mailpit:1025', false],
    ['smtp://127.0.0.1:1025', false],
    ['smtp://[::1]:1025', false],
    ['smtp://[2001:db8::1]:25', true],
    ['smtp://167772161:25', true],
    ['smtp://0x0a000001:25', true],
    ['smtp://localhost:1025', false],
    ['smtp://127.boese.example:25', true],
    ['smtp://127.0.0.1.boese.example:25', true],
    ['smtp://mailserver:25', true],
  ])('startet mit %s, STARTTLS Pflicht: %s', (url, required) => {
    expect(requiresStartTls(production(url))).toBe(required);
  });

  it.each([
    'ignoreTLS=true',
    'secure=false',
    'host=evil.example',
    'requireTLS=true',
    'logger=true&debug=true',
    'url=smtp%3A%2F%2Fevil.example',
    '',
  ])('startet nicht mit ?%s und nennt den Wert nicht', (query) => {
    const url = `smtps://user:geheimwort@smtp.hostinger.com:465?${query}`;
    expect(() => production(url)).toThrow(/SMTP_URL \(.*Punycode.*keine Query/);
    expect(() => production(url)).not.toThrow(/geheimwort|hostinger/);
  });

  it('lässt außerhalb der Produktion alles zu', () => {
    const config = testConfig({ SMTP_URL: 'smtp://mail.example.org:25?ignoreTLS=true' });
    expect(requiresStartTls(config)).toBe(false);
  });
});

describe('Unbrauchbare SMTP_URL', () => {
  const unusable = [
    '',
    'http://u:geheimwort@mail.example.org',
    'smtps://u:geheimwort?x@mail.example.org:465',
    'smtps://u:geheimwort#x@mail.example.org:465',
    'smtps://u:geheimwort/x@mail.example.org:465',
    // Ziffern vor dem Zeichen: Die URL ist lesbar, aber der Host wäre "u".
    'smtp://u:12#geheimwort@mail.example.org:587',
    'smtp://u:12?geheimwort@mail.example.org:587',
    'smtp://u:12/geheimwort@mail.example.org:587',
    // Lesbar, aber nodemailer würfe mit der ganzen URL.
    'smtp://u:geheimwort@%00mail:25',
    'smtp:geheimwort',
  ];

  it.each(unusable)('startet nicht mit %j und gibt nichts davon aus', (url) => {
    let written = '';
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written += String(chunk);
      return true;
    });
    let error: unknown;
    try {
      testConfig({ NODE_ENV: 'production', SMTP_URL: url });
    } catch (thrown) {
      error = thrown;
    }
    spy.mockRestore();
    expect((error as Error).message).toMatch(/^Ungültige Konfiguration: SMTP_URL \(/);
    expect(inspect(error, { depth: null }) + written).not.toMatch(/geheimwort|example\.org/);
  });

  it.each(['smtps://u:geheimwort%3F%23%2F%40@smtp.hostinger.com:465', 'smtp://mailpit:1025/'])(
    'startet mit %s',
    (url) => {
      expect(testConfig({ NODE_ENV: 'production', SMTP_URL: url }).SMTP_URL).toBe(url);
    },
  );

  // Wie auf dem Server: Auch die Ausgabe des Prozesses zeigt nichts vom Wert.
  it.each(['', unusable[2], unusable[3], unusable[4], unusable[5], unusable[8]])(
    'bricht den Start von server.ts ab: %j',
    (url = '') => {
      const run = spawnSync(process.execPath, ['src/server.ts'], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        // Port 1: Käme der Start doch durch, erreicht er keine echte Datenbank.
        env: testEnv({
          NODE_ENV: 'production',
          SMTP_URL: url,
          PORT: '38417',
          DATABASE_URL: 'postgres://api@127.0.0.1:1/test',
          DATABASE_AUTH_URL: 'postgres://auth@127.0.0.1:1/test',
        }),
        encoding: 'utf8',
        timeout: 15_000,
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('Ungültige Konfiguration: SMTP_URL (');
      expect(run.stdout + run.stderr).not.toMatch(/geheimwort|example\.org/);
    },
    20_000,
  );
});

describe('Mailer der API', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['production', 'smtp://u:pw@mail.example.org:587', true],
    ['production', 'smtps://u:pw@mail.example.org:465', false],
    ['production', 'smtp://mailpit:1025', false],
    ['development', 'smtp://u:pw@mail.example.org:587', false],
  ])('übergibt in %s bei %s requireTLS=%s an den Transport', (env, url, required) => {
    const transport = vi.spyOn(nodemailer, 'createTransport');
    createMailer(testConfig({ NODE_ENV: env, SMTP_URL: url }));
    expect(transport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: required }));
  });

  it('gibt beim Erzeugen des Transports keine URL weiter', () => {
    let error: unknown;
    try {
      createSmtpMailer('smtp://u:geheimwort@%00mail:25', 'noreply@goldsteinpt.de');
    } catch (thrown) {
      error = thrown;
    }
    expect((error as Error).message).toBe('Ungültige Konfiguration: SMTP_URL');
    expect(inspect(error, { depth: null })).not.toContain('geheimwort');
  });
});
