/**
 * Testdatenbank pro Testdatei: frische Datenbank, Rollen, alle Migrationen.
 *
 * Braucht DATABASE_ADMIN_URL (Superuser), lokal aus infra/compose, in der CI
 * aus dem Postgres-Service. Die Verbindungen laufen als Superuser mit
 * "-c role=…", verhalten sich also exakt wie die Rollen migrator und api,
 * ohne dass Tests deren Passwörter kennen müssen.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createDatabase, type DatabaseHandle } from '../../src/db/client.ts';
import { runMigrations, setupRoles } from '../../src/db/setup.ts';

const adminUrl = process.env['DATABASE_ADMIN_URL'];

if (adminUrl === undefined && process.env['CI'] !== undefined) {
  throw new Error('DATABASE_ADMIN_URL fehlt: In der CI müssen die Datenbanktests laufen.');
}

/** Lokal ohne Datenbank werden die Tests übersprungen, in der CI nie. */
export const hasDatabase = adminUrl !== undefined;

export interface TestDatabase {
  /** Verbindung als Rolle api: Für sie gilt RLS. */
  api: DatabaseHandle;
  /** Verbindung als Rolle auth (Better Auth). */
  auth: DatabaseHandle;
  /** Verbindung als Rolle migrator (Eigentümer, für Importe). */
  migrator: DatabaseHandle;
  /** Verbindung als Superuser für Testdaten und Prüfungen am Katalog. */
  admin: pg.Pool;
  drop: () => Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  if (adminUrl === undefined) {
    throw new Error('DATABASE_ADMIN_URL fehlt');
  }
  const name = `gt_test_${randomBytes(6).toString('hex')}`;
  const server = new pg.Client({ connectionString: adminUrl });
  await server.connect();
  await server.query(`CREATE DATABASE ${name}`);
  // Rollen gelten für den ganzen Server. Parallele Testdateien richten sie
  // nacheinander ein, sonst meldet Postgres "tuple concurrently updated".
  await server.query('SELECT pg_advisory_lock(4711)');

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const connectionString = url.toString();

  const admin = new pg.Pool({ connectionString, max: 2 });
  try {
    const setupClient = await admin.connect();
    try {
      await setupRoles(setupClient);
    } finally {
      setupClient.release();
    }
    await runMigrations({ connectionString, options: '-c role=migrator' });
  } finally {
    await server.query('SELECT pg_advisory_unlock(4711)');
    await server.end();
  }

  const api = createDatabase(connectionString, { options: '-c role=api', max: 2 });
  const auth = createDatabase(connectionString, { options: '-c role=auth', max: 2 });
  const migrator = createDatabase(connectionString, { options: '-c role=migrator', max: 2 });

  return {
    api,
    auth,
    migrator,
    admin,
    drop: async () => {
      await api.pool.end();
      await auth.pool.end();
      await migrator.pool.end();
      await admin.end();
      const cleanup = new pg.Client({ connectionString: adminUrl });
      await cleanup.connect();
      // pool.end() kehrt zurück, bevor alle Verbindungen zu sind. FORCE würde
      // eine gerade schließende Verbindung abbrechen, deren Fehler dann ohne
      // Empfänger bliebe (57P01, Testlauf rot). Darum kurz warten.
      for (let attempt = 0; attempt < 50; attempt++) {
        const open = await cleanup.query<{ n: string }>(
          'SELECT count(*) AS n FROM pg_stat_activity WHERE datname = $1',
          [name],
        );
        if (Number(open.rows[0]?.n ?? 0) === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await cleanup.end();
    },
  };
}
