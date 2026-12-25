/**
 * Startet server.ts als eigenen Prozess: Was nur dort verdrahtet ist, sieht
 * sonst kein Test.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { testEnv } from '../config.ts';
import { startSmtp } from '../smtp.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, TEST_PASSWORD } from './session.ts';

const SERVER = fileURLToPath(new URL('../../src/server.ts', import.meta.url));

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
}

describe.skipIf(!hasDatabase)('server.ts', () => {
  let t: TestDatabase;
  let child: ChildProcess | undefined;
  const closers: (() => unknown)[] = [];

  const databaseUrl = (role: 'api' | 'auth', port?: number) => {
    const url = new URL(t.api.pool.options.connectionString ?? '');
    if (port !== undefined) url.port = String(port);
    url.searchParams.set('options', `-c role=${role}`);
    return url.href;
  };

  const start = async (env: Record<string, string>) => {
    const port = await freePort();
    child = spawn(process.execPath, [SERVER], {
      env: {
        ...testEnv({
          DATABASE_URL: databaseUrl('api'),
          DATABASE_AUTH_URL: databaseUrl('auth'),
          LOG_LEVEL: 'silent',
          PORT: String(port),
          ...env,
        }),
        PATH: process.env['PATH'],
      },
      stdio: 'ignore',
    });
    const base = `http://127.0.0.1:${String(port)}`;
    await vi.waitFor(() => fetch(`${base}/health`), { timeout: 15_000, interval: 100 });
    return base;
  };

  beforeAll(async () => {
    t = await createTestDatabase();
  });

  afterEach(async () => {
    if (child?.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await once(child, 'exit');
    }
    for (const close of closers.splice(0)) await close();
  });

  afterAll(async () => {
    await t.drop();
  });

  it('gibt beiden Pools das Zeitlimit je Abfrage mit', async () => {
    const target = new URL(t.api.pool.options.connectionString ?? '');
    const startups: string[] = [];
    const sockets: Socket[] = [];
    const proxy = createServer((client) => {
      const upstream = connect(Number(target.port), target.hostname);
      for (const socket of [client, upstream]) socket.on('error', () => undefined);
      sockets.push(client, upstream);
      client.once('data', (data) => startups.push(data.toString('latin1')));
      client.pipe(upstream);
      upstream.pipe(client);
    }).listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    closers.push(() => {
      for (const socket of sockets) socket.destroy();
      proxy.close();
    });
    const { port } = proxy.address() as AddressInfo;
    const base = await start({
      DATABASE_URL: databaseUrl('api', port),
      DATABASE_AUTH_URL: databaseUrl('auth', port),
    });
    expect((await fetch(`${base}/health/bereit`)).status).toBe(200);
    for (const role of ['api', 'auth']) {
      const ofRole = startups.filter((startup) => startup.includes(`role=${role}`));
      expect(ofRole.length).toBeGreaterThan(0);
      for (const startup of ofRole) expect(startup).toContain('statement_timeout\u000015000\u0000');
    }
  }, 30_000);

  it('prüft den Pool der Anmeldung in /health/bereit', async () => {
    const base = await start({ DATABASE_AUTH_URL: 'postgres://auth@127.0.0.1:1/gt' });
    expect((await fetch(`${base}/health/bereit`)).status).toBe(503);
  }, 30_000);

  it('wartet beim Beenden auf offene Mails', async () => {
    const smtp = await startSmtp('slow');
    closers.push(() => smtp.close());
    const base = await start({ SMTP_URL: smtp.url });
    const response = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { ...ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ina', email: 'ina@example.org', password: TEST_PASSWORD }),
    });
    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(smtp.received.message).not.toBe(''), { timeout: 5000 });
    expect(smtp.accepted()).toBe(false);
    child?.kill('SIGTERM');
    if (child !== undefined) await once(child, 'exit');
    expect(child?.exitCode).toBe(0);
    expect(smtp.accepted()).toBe(true);
  }, 30_000);
});
