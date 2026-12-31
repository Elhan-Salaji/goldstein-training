/**
 * Kontolöschung gegen gleichzeitige Schreibvorgänge (#288, ADR 0019): kein
 * Deadlock, kein 500. RENNEN_LAEUFE=50 wiederholt jeden Fall öfter.
 */
import { TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { cleanUp } from '../../src/maintenance.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

const RUNS = Number(process.env['RENNEN_LAEUFE'] ?? '4');

interface Person {
  cookie: string;
  id: string;
}
type Method = 'GET' | 'POST' | 'PUT';

describe.skipIf(!hasDatabase)('Kontolöschung im Wettlauf', { timeout: 600_000 }, () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  let counter = 0;

  beforeAll(async () => {
    t = await createTestDatabase();
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const call = (who: Person, method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: who.cookie },
      // Grenzen je Route zählen nach IP, jeder Lauf braucht eigene.
      remoteAddress: `10.${String(counter >> 8)}.${String(counter & 255)}.1`,
    });
  const ok = async (who: Person, method: Method, url: string, payload?: object) => {
    const response = await call(who, method, url, payload);
    expect(response.statusCode, `${method} ${url} ${response.body}`).toBeLessThan(300);
    return response.json<{ id: string }>();
  };
  const person = async (): Promise<Person & { email: string }> => {
    counter += 1;
    const email = `r${String(counter)}@example.org`;
    return { ...(await signUpAndIn(app, mailer, email)), email };
  };
  const remove = (who: Person) =>
    call(who, 'POST', '/api/auth/delete-user', { password: TEST_PASSWORD });

  const sets = [{ metrics: { weight_kg: 60, reps: 8 }, completed: true }];

  /** Trainer mit Kunde, eigener Übung, zugewiesenen Routinen und einem Workout. */
  const setup = async () => {
    const trainer = await person();
    const client = await person();
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'trainer')`, [
      trainer.id,
    ]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [trainer.id]);
    const linked = await ok(client, 'POST', '/trainer-links', {
      trainerEmail: trainer.email,
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    await ok(trainer, 'POST', `/trainer-links/${linked.id}/accept`, {});
    const exercise = (
      await ok(trainer, 'POST', '/exercises', {
        translations: { de: { name: 'Trainerzug' } },
        exerciseType: 'weight_reps',
      })
    ).id;
    const plan = {
      name: 'Plan',
      exercises: [{ exerciseId: exercise, sets: [{ targetMetrics: { reps: 8 } }] }],
    };
    const assign = () => call(trainer, 'POST', `/trainer/clients/${client.id}/routines`, plan);
    const routineId = (await assign()).json<{ id: string }>().id;
    await assign();
    return { trainer, client, exercise, routineId, plan, assign };
  };
  type Setup = Awaited<ReturnType<typeof setup>>;

  const push = (seen: Setup) =>
    call(seen.client, 'POST', '/sync/push', {
      changes: Array.from({ length: 10 }, () => ({
        type: 'workout',
        id: randomUUID(),
        op: 'put',
        routineId: seen.routineId,
        data: {
          name: 's',
          startedAt: new Date(Date.now() - 3_600_000).toISOString(),
          endedAt: new Date(Date.now() - 1_800_000).toISOString(),
          exercises: [{ exerciseId: seen.exercise, sets }],
        },
      })),
    });

  type Call = () => PromiseLike<{ statusCode: number; body: string }>;
  /** Beide gleichzeitig, abwechselnd um ein paar Millisekunden versetzt. */
  const race = async (seen: Setup, first: Call, second: Call, run: number) => {
    const delay = Math.random() * 25;
    const later = async (request: Call, wait: number) => {
      await sleep(wait);
      return request();
    };
    return Promise.all([
      later(first, run % 2 === 0 ? 0 : delay),
      later(second, run % 2 === 0 ? delay : 0),
    ]);
  };

  const repeat = async (
    other: (seen: Setup) => Call,
    deleted: (seen: Setup) => Person = (seen) => seen.trainer,
  ) => {
    for (let run = 0; run < RUNS; run += 1) {
      const seen = await setup();
      const [gone, parallel] = await race(seen, () => remove(deleted(seen)), other(seen), run);
      expect(gone.statusCode, `Lauf ${String(run)}: ${gone.body}`).toBe(200);
      expect(parallel.statusCode, `Lauf ${String(run)}: ${parallel.body}`).toBeLessThan(500);
      expect(parallel.body, `Lauf ${String(run)}`).not.toContain('Interner Fehler');
    }
  };

  it('Trainer löscht, während der Kunde synchronisiert', async () => {
    await repeat((seen) => () => push(seen));
  });

  it('Trainer löscht, während der Kunde ein Workout startet', async () => {
    await repeat(
      (seen) => () => call(seen.client, 'POST', '/workouts', { routineId: seen.routineId }),
    );
  });

  it('Trainer löscht, während der Kunde die zugewiesene Routine ändert', async () => {
    await repeat(
      (seen) => () => call(seen.client, 'PUT', `/routines/${seen.routineId}`, seen.plan),
    );
  });

  it('Trainer löscht, während er auf einem zweiten Gerät eine Routine zuweist', async () => {
    await repeat((seen) => () => seen.assign());
  });

  it('Trainer und Kunde löschen gleichzeitig', async () => {
    await repeat((seen) => () => remove(seen.client));
  });

  it('Kunde löscht, während sein Gerät synchronisiert', async () => {
    await repeat(
      (seen) => () => push(seen),
      (seen) => seen.client,
    );
  });

  /** Wartet, bis jemand in dieser Datenbank auf eine Sync-Sperre wartet. */
  const untilBlocked = async (holder: pg.PoolClient) => {
    const waiting = `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
      AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
    for (let attempt = 0; (await holder.query(waiting)).rowCount === 0; attempt += 1) {
      expect(attempt).toBeLessThan(600);
      await sleep(25);
    }
  };

  /** Hält die Sync-Sperre von `locked`, während `start` löscht; `check` läuft im Warten. */
  const whileLocked = async <T>(
    locked: string,
    start: () => Promise<T>,
    check: (holder: pg.PoolClient) => Promise<void>,
  ): Promise<T> => {
    const holder = await t.admin.connect();
    let running: Promise<T> | undefined;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(app.sync_lock_key($1))', [locked]);
      running = start();
      running.catch(() => undefined);
      await untilBlocked(holder);
      await check(holder);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    return running;
  };

  /** NOWAIT scheitert mit 55P03, wenn die Zeile schon gesperrt ist. */
  const expectUnlocked = async (holder: pg.PoolClient, userId: string, tables: string[]) => {
    for (const table of tables) {
      const column = table === '"user"' ? 'id' : 'user_id';
      const sql = `SELECT 1 FROM ${table} WHERE ${column} = $1 FOR UPDATE NOWAIT`;
      expect((await holder.query(sql, [userId])).rowCount, sql).toBeGreaterThan(0);
    }
  };

  it('die Löschung wartet auf die Sync-Sperren, bevor sie eine Zeile sperrt', async () => {
    const seen = await setup();
    // Als liefe gerade ein Sync des Kunden.
    const response = await whileLocked(
      seen.client.id,
      async () => remove(seen.trainer),
      (holder) => expectUnlocked(holder, seen.trainer.id, ['session', 'account', '"user"']),
    );
    expect(response.statusCode).toBe(200);
  });

  it('das Skript zum Löschen sperrt ebenfalls zuerst', async () => {
    const adminUrl = process.env['DATABASE_ADMIN_URL'] ?? '';
    const found = await person();
    const media = await mkdtemp(join(tmpdir(), 'gt-konto-'));
    const password = randomBytes(32).toString('hex');
    const url = new URL(adminUrl);
    url.pathname = `/${(await t.admin.query<{ db: string }>('SELECT current_database() AS db')).rows[0]?.db ?? ''}`;
    // Rollen gelten für den ganzen Server: dieselbe Sperre wie im Testaufbau.
    const server = new pg.Client({ connectionString: adminUrl });
    await server.connect();
    try {
      await server.query('SELECT pg_advisory_lock(4711)');
      await server.query(`ALTER ROLE migrator PASSWORD ${server.escapeLiteral(password)}`);
      const exit = await whileLocked(
        found.id,
        async () => {
          const child = spawn(
            process.execPath,
            ['scripts/konto-loeschen.ts', found.email, found.email],
            {
              cwd: fileURLToPath(new URL('../..', import.meta.url)),
              env: {
                DATABASE_ADMIN_URL: url.toString(),
                MIGRATOR_PASSWORD: password,
                MEDIA_DIR: media,
              },
              stdio: 'ignore',
              timeout: 30_000,
            },
          );
          return ((await once(child, 'exit')) as [number | null])[0];
        },
        (holder) => expectUnlocked(holder, found.id, ['session', 'account', '"user"']),
      );
      expect(exit).toBe(0);
      const left = await t.admin.query('SELECT 1 FROM "user" WHERE id = $1', [found.id]);
      expect(left.rowCount).toBe(0);
    } finally {
      await server.end();
      await rm(media, { recursive: true, force: true });
    }
  });

  it('auch das Aufräumen unbestätigter Konten sperrt zuerst', async () => {
    const stale = await person();
    await t.admin.query(
      `UPDATE "user" SET email_verified = false, created_at = now() - interval '8 days'
       WHERE id = $1`,
      [stale.id],
    );
    await t.admin.query(
      `UPDATE session SET expires_at = now() - interval '2 days' WHERE user_id = $1`,
      [stale.id],
    );
    await whileLocked(
      stale.id,
      () => cleanUp(t.api.db, t.auth.db),
      (holder) => expectUnlocked(holder, stale.id, ['session', 'account', '"user"']),
    );
    const left = await t.admin.query('SELECT 1 FROM "user" WHERE id = $1', [stale.id]);
    expect(left.rowCount).toBe(0);
  });

  it('mehrere Sperren kommen aufsteigend nach Schlüssel', async () => {
    // Feste Kennungen: So hängt nicht vom Zufall ab, ob eine fehlende Sortierung auffällt.
    const ids = Array.from(
      { length: 8 },
      (_, n) => `00000000-0000-7000-8000-00000000000${String(n + 1)}`,
    );
    const [trainer, ...clients] = ids as [string, ...string[]];
    for (const id of ids) {
      await t.admin.query(`INSERT INTO "user" (id, name, email) VALUES ($1, 'S', $2)`, [
        id,
        `${id}@example.org`,
      ]);
    }
    // Ehemalige Kunden reichen: Sie zählen für die Sperren ebenso.
    for (const client of clients) {
      await t.admin.query(
        `WITH agreed AS (
           INSERT INTO consent (user_id, purpose, version)
           VALUES ($2, 'trainer_sharing', '1') RETURNING id
         )
         INSERT INTO trainer_client_link (trainer_id, client_id, consent_id, status)
         SELECT $1, $2, id, 'ended' FROM agreed`,
        [trainer, client],
      );
    }
    const sorted = (
      await t.admin.query<{ id: string }>(
        'SELECT id FROM unnest($1::uuid[]) AS id ORDER BY app.sync_lock_key(id)',
        [ids],
      )
    ).rows.map((row) => row.id);
    await whileLocked(
      sorted.at(-1) ?? '',
      () => t.auth.pool.query('SELECT app.lock_for_account_deletion($1)', [trainer]),
      async (holder) => {
        // Wer beim höchsten Schlüssel wartet, hält schon alle niedrigeren.
        for (const id of sorted.slice(0, -1)) {
          const { rows } = await holder.query<{ free: boolean }>(
            'SELECT pg_try_advisory_xact_lock(app.sync_lock_key($1)) AS free',
            [id],
          );
          expect(rows[0]?.free, id).toBe(false);
        }
      },
    );
  });
});
