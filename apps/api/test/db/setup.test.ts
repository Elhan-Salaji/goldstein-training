/** db-setup.ts bei gescheiterter Migration: Ausgabe ohne Werte aus der Datenbank. */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { hasDatabase } from './harness.ts';

const WERT = 'geheimer.wert@example.org';

describe.skipIf(!hasDatabase)('Datenbank-Einrichtung scheitert (#239)', () => {
  it('nennt Code, Constraint, Tabelle und Migration, aber keine Werte', async () => {
    const adminUrl = process.env['DATABASE_ADMIN_URL'] ?? '';
    const name = `gt_setup_${randomBytes(6).toString('hex')}`;
    const server = new pg.Client({ connectionString: adminUrl });
    await server.connect();
    await server.query(`CREATE DATABASE ${name}`);
    // Wie im Harness: Rollen gelten serverweit.
    await server.query('SELECT pg_advisory_lock(4711)');
    try {
      const url = new URL(adminUrl);
      url.pathname = `/${name}`;
      const database = new pg.Client({ connectionString: url.toString() });
      await database.connect();
      // Scheitert an der ersten Tabelle, mit Werten in Meldung und Detail.
      await database.query(`
        CREATE FUNCTION stopp() RETURNS event_trigger LANGUAGE plpgsql AS $$ BEGIN
          IF current_query() NOT LIKE '%__drizzle%' THEN
            RAISE unique_violation USING MESSAGE = 'doppelt ${WERT}', DETAIL = 'Key=(${WERT})',
              CONSTRAINT = 'user_email_unique', TABLE = 'user';
          END IF;
        END $$;
        CREATE EVENT TRIGGER stopp ON ddl_command_end
          WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION stopp();
      `);
      await database.end();

      const password = () => randomBytes(32).toString('hex');
      const run = spawnSync(process.execPath, ['scripts/db-setup.ts'], {
        cwd: fileURLToPath(new URL('../..', import.meta.url)),
        env: {
          DATABASE_ADMIN_URL: url.toString(),
          MIGRATOR_PASSWORD: password(),
          API_DB_PASSWORD: password(),
          AUTH_DB_PASSWORD: password(),
        },
        encoding: 'utf8',
        timeout: 30_000,
      });
      const output = run.stdout + run.stderr;
      expect(run.status).toBe(1);
      expect(output).toMatch(
        /Migration 0001_feature_flag, Code 23505, Constraint user_email_unique, Tabelle user/,
      );
      expect(output).not.toMatch(/geheimer|example\.org|CREATE TABLE|params|DETAIL/);
    } finally {
      await server.query('SELECT pg_advisory_unlock(4711)');
      await server.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await server.end();
    }
  }, 40_000);
});
