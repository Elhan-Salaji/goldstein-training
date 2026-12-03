import { type Challenge, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { MemoryMailer } from '../src/mail.ts';
import { testConfig } from './config.ts';

const anfrage = {
  form: 'erstgespraech',
  name: 'Max Muster',
  telefon: '+49 170 1234567',
  email: 'max@example.org',
  einwilligung: true,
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
});
