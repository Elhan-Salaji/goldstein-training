import { once } from 'node:events';
import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createDatabase } from '../../src/db/client.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

/** Leitet zu PostgreSQL weiter und kann offene Verbindungen stumm verwerfen. */
async function proxy(target: URL) {
  const sockets: Socket[] = [];
  const pairs: [Socket, Socket][] = [];
  const server = createServer((client) => {
    const upstream = connect(Number(target.port), target.hostname);
    for (const socket of [client, upstream]) socket.on('error', () => undefined);
    sockets.push(client, upstream);
    pairs.push([client, upstream]);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = new URL(target);
  url.port = String((server.address() as AddressInfo).port);
  return {
    url: url.href,
    drop() {
      for (const [client, upstream] of pairs.splice(0)) {
        client.unpipe();
        upstream.unpipe();
        client.resume();
      }
    },
    close() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}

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

  const status = async (app: Awaited<ReturnType<typeof buildApp>>) =>
    (await app.inject({ method: 'GET', url: '/health/bereit' })).statusCode;

  it('erholt sich, wenn eine Verbindung stumm verworfen wurde', async () => {
    const through = await proxy(new URL(t.api.pool.options.connectionString ?? ''));
    const database = createDatabase(through.url, { options: '-c role=api', max: 1 });
    const app = await buildApp({
      config: testConfig(),
      logger: false,
      services: { db: database.db, mailer: new MemoryMailer() },
    });
    expect(await status(app)).toBe(200);
    through.drop();
    expect(await status(app)).toBe(503);
    await expect.poll(() => status(app), { timeout: 5000, interval: 500 }).toBe(200);
    await app.close();
    await database.pool.end();
    through.close();
  }, 20_000);

  it('prüft auch die Verbindung der Anmeldung', async () => {
    const broken = createDatabase('postgres://auth@127.0.0.1:1/gt');
    const app = await buildApp({
      config: testConfig(),
      logger: false,
      services: { db: t.api.db, authDb: broken.db, mailer: new MemoryMailer() },
    });
    expect(await status(app)).toBe(503);
    await app.close();
    await broken.pool.end();
  });
});
