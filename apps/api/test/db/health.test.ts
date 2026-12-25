import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

describe.skipIf(!hasDatabase)('GET /health/bereit', () => {
  let t: TestDatabase;

  beforeAll(async () => {
    t = await createTestDatabase();
  });

  afterAll(async () => {
    await t.drop();
  });

  it('meldet 200, wenn die Datenbank antwortet', async () => {
    const app = await buildApp({
      config: testConfig(),
      logger: false,
      services: { db: t.api.db, mailer: new MemoryMailer() },
    });
    const response = await app.inject({ method: 'GET', url: '/health/bereit' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    await app.close();
  });
});
