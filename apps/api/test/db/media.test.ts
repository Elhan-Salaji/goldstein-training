import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { MemoryStorage } from '../../src/media/storage.ts';
import { importImages, type WgerImage } from '../../src/wger/images.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

const PASSWORT = 'lange-sichere-passphrase-42';
const ORIGIN = { origin: 'https://goldsteinpt.de' };

const wgerImage = (uuid: string, changes: Partial<WgerImage> = {}): WgerImage => ({
  uuid,
  exercise_uuid: bankdruecken.uuid,
  image: `https://wger.de/media/exercise-images/${uuid}.png`,
  is_main: false,
  license: 2,
  license_author: 'Fotograf',
  ...changes,
});

describe.skipIf(!hasDatabase)('Übungsbilder', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let cookie: string;
  let exerciseId: string;
  const storage = new MemoryStorage();
  const downloads: string[] = [];
  const config = testConfig();
  const mailer = new MemoryMailer();

  const download = async (url: string) => {
    downloads.push(url);
    if (url.includes('kaputt')) return Buffer.from('<svg/>');
    return sharp({ create: { width: 800, height: 600, channels: 3, background: '#f9a22b' } })
      .png()
      .toBuffer();
  };
  const run = (images: WgerImage[]) =>
    importImages(t.migrator.db, storage, images, licenses, download);

  beforeAll(async () => {
    t = await createTestDatabase();
    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    await importExercises(t.migrator.db, [item]);
    const { rows } = await t.admin.query<{ id: string }>(`SELECT id FROM exercise`);
    exerciseId = rows[0]?.id ?? '';

    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: false,
      services: { db: t.api.db, auth, mailer, storage },
    });
    await app.ready();
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, payload, headers: ORIGIN });
    await post('/api/auth/sign-up/email', {
      name: 'Anna',
      email: 'anna@example.org',
      password: PASSWORT,
    });
    const link = /https?:\/\/\S+/.exec(mailer.lastTo('anna@example.org')?.text ?? '')?.[0] ?? '';
    await app.inject({ method: 'GET', url: new URL(link).pathname + new URL(link).search });
    const response = await post('/api/auth/sign-in/email', {
      email: 'anna@example.org',
      password: PASSWORT,
    });
    cookie =
      [response.headers['set-cookie'] ?? []]
        .flat()
        .find((c) => c.startsWith('gt.session_token='))
        ?.split(';')[0] ?? '';
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe('Import', () => {
    it('lädt, kodiert neu und verknüpft, Hauptbild zuerst', async () => {
      const result = await run([
        wgerImage('11111111-1111-4111-8111-111111111111'),
        wgerImage('22222222-2222-4222-8222-222222222222', { is_main: true, license_author: '' }),
        wgerImage('33333333-3333-4333-8333-333333333333', { exercise_uuid: 'unbekannt' }),
        wgerImage('44444444-4444-4444-8444-444444444444', { image: 'https://example.org/x.png' }),
        wgerImage('55555555-5555-4555-8555-555555555555', {
          image: 'https://wger.de/media/kaputt.png',
        }),
      ]);
      expect(result).toMatchObject({ created: 2, updated: 0, skipped: 1 });
      expect(result.failed.map((f) => f.reason)).toEqual([
        'fremde Adresse',
        'Erlaubt sind JPEG, PNG, WebP, GIF und AVIF.',
      ]);
      expect(downloads.map((url) => new URL(url).hostname)).not.toContain('example.org');
      expect(storage.files.size).toBe(4);
      const { rows } = await t.admin.query(
        `SELECT m.license, m.license_author, m.visibility, em.position, em.is_main
           FROM media m JOIN exercise_media em ON em.media_id = m.id ORDER BY em.position`,
      );
      expect(rows).toEqual([
        {
          license: 'CC-BY-SA 4',
          license_author: 'wger.de',
          visibility: 'public',
          position: 0,
          is_main: true,
        },
        {
          license: 'CC-BY-SA 4',
          license_author: 'Fotograf',
          visibility: 'public',
          position: 1,
          is_main: false,
        },
      ]);
    });

    it('wiederholt lädt nichts erneut, Lizenzangaben werden aktualisiert', async () => {
      downloads.length = 0;
      const result = await run([
        wgerImage('11111111-1111-4111-8111-111111111111', { license_author: 'Neu' }),
      ]);
      expect(result).toMatchObject({ created: 0, updated: 1 });
      expect(downloads).toEqual([]);
      const { rows } = await t.admin.query(
        `SELECT license_author FROM media WHERE source_ref = '11111111-1111-4111-8111-111111111111'`,
      );
      expect(rows).toEqual([{ license_author: 'Neu' }]);
    });
  });

  describe('API', () => {
    it('liefert Bilder in Liste und Detail mit Lizenz', async () => {
      const list = await app.inject({ method: 'GET', url: '/exercises', headers: { cookie } });
      const [item] = (list.json() as { items: { thumbnail: string | null }[] }).items;
      expect(item?.thumbnail).toMatch(/^\/media\/[0-9a-f-]{36}\/thumb$/);

      const detail = await app.inject({
        method: 'GET',
        url: `/exercises/${exerciseId}`,
        headers: { cookie },
      });
      const body = detail.json() as { images: { main: boolean; license: object }[] };
      expect(body.images).toHaveLength(2);
      expect(body.images[0]).toMatchObject({
        main: true,
        license: { name: 'CC-BY-SA 4', author: 'wger.de' },
      });
    });

    it('liefert öffentliche Bilder ohne Anmeldung als WebP aus', async () => {
      const { rows } = await t.admin.query<{ id: string }>(`SELECT id FROM media LIMIT 1`);
      const response = await app.inject({ method: 'GET', url: `/media/${rows[0]?.id}/thumb` });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toBe('image/webp');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['cache-control']).toContain('immutable');
      expect((await sharp(response.rawPayload).metadata()).format).toBe('webp');
    });

    it('private Medien gibt es hier nicht, fehlerhafte Pfade ergeben 400', async () => {
      const { rows } = await t.admin.query<{ id: string }>(
        `INSERT INTO media (mime, bytes, width, height, sha256, visibility, source, owner_id)
         SELECT 'image/webp', 1, 1, 1, 'x', 'private', 'user', id FROM "user" LIMIT 1
         RETURNING id`,
      );
      const id = rows[0]?.id ?? '';
      await storage.put(id, 'thumb', Buffer.from('geheim'));
      const response = await app.inject({ method: 'GET', url: `/media/${id}/thumb` });
      expect(response.statusCode).toBe(404);
      for (const url of [`/media/${id}/original`, '/media/abc/thumb', `/media/${id}/..%2F..`]) {
        expect([400, 404]).toContain((await app.inject({ method: 'GET', url })).statusCode);
      }
    });
  });
});
