import { DrizzleQueryError } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { testConfig } from './config.ts';

const config = testConfig({ RATE_LIMIT_PER_MINUTE: '3' });

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  app.get('/test/fehler', () => {
    throw new Error('geheimes Detail');
  });
  await app.ready();
});

afterAll(() => app.close());

describe('Grundgerüst', () => {
  it('meldet sich unter /health', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('setzt Sicherheits-Header', async () => {
    const { headers } = await app.inject({ method: 'GET', url: '/health' });
    expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('erlaubt CORS nur für die Website', async () => {
    const erlaubt = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://goldsteinpt.de' },
    });
    expect(erlaubt.headers['access-control-allow-origin']).toBe('https://goldsteinpt.de');
    expect(erlaubt.headers['access-control-allow-credentials']).toBe('true');

    const fremd = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://boese.example' },
    });
    expect(fremd.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('antwortet bei unbekannten Pfaden mit 404 als JSON', async () => {
    const response = await app.inject({ method: 'GET', url: '/gibt-es-nicht' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'Nicht gefunden' });
  });

  it('verrät bei Fehlern keine Details', async () => {
    const response = await app.inject({ method: 'GET', url: '/test/fehler' });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('geheimes Detail');
  });

  it('loggt bei Datenbankfehlern keine Abfrageparameter', async () => {
    let log = '';
    const logged = await buildApp({
      config,
      logger: { level: 'info', stream: { write: (line: string) => void (log += line) } },
    });
    logged.get('/test/datenbank', () => {
      const cause = Object.assign(new Error('Wert "geheime Notiz" ist ungültig'), {
        code: '23505',
        constraint: 'user_email_unique',
        detail: 'Key (email)=(person@example.org) already exists.',
      });
      throw new DrizzleQueryError(
        'insert into "user" ("email", "note") values ($1, $2)',
        ['person@example.org', 'geheime Notiz\n    at Kniebeuge'],
        cause,
      );
    });
    const response = await logged.inject({ method: 'GET', url: '/test/datenbank' });
    await logged.close();

    expect(response.statusCode).toBe(500);
    expect(log).not.toContain('person@example.org');
    expect(log).not.toContain('geheime Notiz');
    expect(log).not.toContain('Kniebeuge');
    expect(log).toContain('values ($1, $2)');
    expect(log).toContain('"code":"23505"');
    expect(log).toContain('user_email_unique');
    expect(log).toContain('app.test.ts');
  });

  it('begrenzt Anfragen pro Minute', async () => {
    const limited = await buildApp({ config, logger: false });
    limited.get('/test/zaehlen', () => ({ ok: true }));
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      codes.push((await limited.inject({ method: 'GET', url: '/test/zaehlen' })).statusCode);
    }
    await limited.close();
    expect(codes).toEqual([200, 200, 200, 429]);
  });
});

describe('Konfiguration', () => {
  it('startet nicht ohne erlaubte Origins', () => {
    expect(() => loadConfig({})).toThrow('WEB_ORIGINS');
  });

  it('lehnt ungültige Origins ab', () => {
    expect(() => testConfig({ WEB_ORIGINS: 'javascript:alert(1)' })).toThrow('WEB_ORIGINS');
  });

  it('verlangt ein langes Geheimnis für die Anmeldung', () => {
    expect(() => testConfig({ BETTER_AUTH_SECRET: 'kurz' })).toThrow('BETTER_AUTH_SECRET');
  });
});
