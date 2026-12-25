/**
 * Reihenfolge der Übungsliste (#123): Favoriten, dann Übungen mit deutschem
 * Namen, dann die übrigen aus wger (nur englisch), jeweils nach Name.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise, type WgerExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

const nurEnglisch: WgerExercise = {
  ...bankdruecken,
  uuid: 'c7f6d8c6-1111-4b4b-9c9c-000000000002',
  translations: [
    { language: 2, name: '45° lateral raises', description: '', license: 1, license_author: 'x' },
  ],
};
const zug: WgerExercise = {
  ...bankdruecken,
  uuid: 'c7f6d8c6-1111-4b4b-9c9c-000000000003',
  translations: [
    { language: 1, name: 'Zug am Kabel', description: '', license: 1, license_author: 'x' },
    { language: 2, name: 'Cable row', description: '', license: 1, license_author: 'x' },
  ],
};

describe.skipIf(!hasDatabase)('Reihenfolge der Übungsliste', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let cookie = '';
  const mailer = new MemoryMailer();

  const names = async (url: string) =>
    (
      (await app.inject({ method: 'GET', url, headers: { ...ORIGIN, cookie } })).json() as {
        items: { name: string }[];
      }
    ).items.map((item) => item.name);

  beforeAll(async () => {
    t = await createTestDatabase();
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    const items = [bankdruecken, nurEnglisch, zug].map((fixture) => {
      const item = transformExercise(fixture, licenses);
      if (item === null) throw new Error('Fixture ungültig');
      return item;
    });
    await importExercises(t.migrator.db, items);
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
    cookie = (await signUpAndIn(app, mailer, 'anna@example.org')).cookie;
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('deutsche Namen vor rein englischen, beide nach Alphabet', async () => {
    expect(await names('/exercises?scope=global')).toEqual([
      'Bankdrücken LH',
      'Zug am Kabel',
      '45° lateral raises',
    ]);
  });

  it('Favoriten stehen trotzdem ganz oben', async () => {
    const list = (
      await app.inject({
        method: 'GET',
        url: '/exercises?q=lateral',
        headers: { ...ORIGIN, cookie },
      })
    ).json() as { items: { id: string }[] };
    const id = list.items[0]?.id ?? '';
    await app.inject({
      method: 'PUT',
      url: `/exercises/${id}/favorite`,
      headers: { ...ORIGIN, cookie },
    });
    expect(await names('/exercises?scope=global')).toEqual([
      '45° lateral raises',
      'Bankdrücken LH',
      'Zug am Kabel',
    ]);
  });
});
