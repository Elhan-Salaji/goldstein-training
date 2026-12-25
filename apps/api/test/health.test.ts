import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createDatabase, type DatabaseHandle } from '../src/db/client.ts';
import { MemoryMailer } from '../src/mail.ts';
import { testConfig } from './config.ts';

/** Ein "Datenbankserver", der Verbindungen annimmt und nie antwortet. */
const silent = async () => {
  const sockets: Socket[] = [];
  const server: Server = createServer((socket) => void sockets.push(socket));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const stop = () => {
    for (const socket of sockets) socket.destroy();
    return new Promise((resolve) => server.close(resolve));
  };
  return { port: (server.address() as AddressInfo).port, sockets, stop };
};

const appWith = async (database: DatabaseHandle) =>
  buildApp({
    config: testConfig(),
    logger: false,
    services: { db: database.db, mailer: new MemoryMailer() },
  });

describe('GET /health/bereit ohne Datenbank', () => {
  let server: Awaited<ReturnType<typeof silent>>;

  beforeAll(async () => {
    server = await silent();
  });

  afterAll(async () => {
    await server.stop();
  });

  it('meldet 503 ohne Details, /health bleibt 200', async () => {
    // Port 1: nichts lauscht dort.
    const database = createDatabase('postgres://api:geheimwort@127.0.0.1:1/gt');
    const app = await appWith(database);
    const ready = await app.inject({ method: 'GET', url: '/health/bereit' });
    expect(ready.statusCode).toBe(503);
    expect(ready.json()).toEqual({ status: 'nicht bereit' });
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ status: 'ok' });
    await app.close();
    await database.pool.end();
  });

  it('wartet nicht auf eine stumme Datenbank und fragt nur einmal gleichzeitig', async () => {
    const database = createDatabase(`postgres://api@127.0.0.1:${String(server.port)}/gt`);
    const app = await appWith(database);
    const started = Date.now();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => app.inject({ method: 'GET', url: '/health/bereit' })),
    );
    expect(Date.now() - started).toBeLessThan(4000);
    for (const response of responses) expect(response.statusCode).toBe(503);
    expect(server.sockets).toHaveLength(1);
    await app.close();
    await server.stop();
    await vi.waitFor(() => expect(database.pool.totalCount).toBe(0));
    await database.pool.end();
  });

  it('erlaubt 30 Aufrufe je Minute', async () => {
    const database = createDatabase('postgres://api@127.0.0.1:1/gt');
    const app = await appWith(database);
    const codes = [];
    for (let i = 0; i < 31; i += 1) {
      codes.push((await app.inject({ method: 'GET', url: '/health/bereit' })).statusCode);
    }
    expect(codes.slice(0, 30)).not.toContain(429);
    expect(codes[30]).toBe(429);
    await app.close();
    await database.pool.end();
  });
});
