/**
 * Datenbankrollen und Migrationen (ADR 0007).
 *
 * - migrator: besitzt Schema und Tabellen, führt Migrationen aus. Nur beim Deploy.
 * - api: liest und schreibt Daten, besitzt nichts, hat kein BYPASSRLS.
 *   Für sie gelten alle RLS-Policies.
 * - auth: nur für Better Auth. Sieht Sessions, Passwort-Hashes und
 *   2FA-Geheimnisse, sonst nichts.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DrizzleQueryError } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { maskText } from '../log.ts';
import { keepAlive } from './client.ts';

export const ROLES = ['migrator', 'api', 'auth'] as const;
export type RoleName = (typeof ROLES)[number];

export interface RoleSetupOptions {
  /** Passwörter setzen (Produktion, lokale Entwicklung). Ohne Angabe bleibt das Passwort unverändert. */
  passwords?: Partial<Record<RoleName, string>>;
}

/** Legt die Rollen an und vergibt Rechte. Wiederholbar. Braucht einen Superuser. */
export async function setupRoles(
  admin: pg.ClientBase,
  options: RoleSetupOptions = {},
): Promise<void> {
  for (const role of ROLES) {
    await admin.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') THEN
          CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END $$`);
    await admin.query(`ALTER ROLE ${role} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    const password = options.passwords?.[role];
    if (password !== undefined) {
      if (password.length < 24) {
        throw new Error(`Passwort für ${role} ist zu kurz (mindestens 24 Zeichen)`);
      }
      await admin.query(`ALTER ROLE ${role} PASSWORD ${admin.escapeLiteral(password)}`);
    }
  }

  const { rows } = await admin.query<{ db: string }>('SELECT current_database() AS db');
  const database = admin.escapeIdentifier(rows[0]?.db ?? '');
  await admin.query(`
    REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
    GRANT CONNECT ON DATABASE ${database} TO migrator, api, auth;
    GRANT CREATE ON DATABASE ${database} TO migrator;
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    GRANT USAGE, CREATE ON SCHEMA public TO migrator;
    GRANT USAGE ON SCHEMA public TO api, auth;
    ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO api;
    ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO api;
  `);
}

export const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export class MigrationError extends Error {
  readonly migration: string | undefined;

  constructor(migration: string | undefined, cause: unknown) {
    super('Migration gescheitert', { cause });
    this.migration = migration;
  }
}

/** Name der ersten offenen Migration, die die gescheiterte Anweisung enthält. */
async function failedMigration(pool: pg.Pool, error: unknown): Promise<string | undefined> {
  if (!(error instanceof DrizzleQueryError)) return undefined;
  try {
    const { rows } = await pool.query<{ last: string | null }>(
      'SELECT max(created_at) AS last FROM drizzle.__drizzle_migrations',
    );
    const last = Number(rows[0]?.last ?? 0);
    const index = readMigrationFiles({ migrationsFolder }).findIndex(
      (file) => file.folderMillis > last && file.sql.includes(error.query),
    );
    const journal = JSON.parse(
      await readFile(`${migrationsFolder}/meta/_journal.json`, 'utf8'),
    ) as { entries: { tag: string }[] };
    return journal.entries[index]?.tag;
  } catch {
    return undefined;
  }
}

/**
 * Meldung für .deploy.log und das Protokoll in GitHub. Meldung, Detail, Abfrage
 * und Parameter von PostgreSQL können Daten enthalten und fehlen deshalb.
 */
export function describeSetupError(error: unknown): string {
  const migration = error instanceof MigrationError ? error.migration : undefined;
  const failed = error instanceof MigrationError ? error.cause : error;
  const database = failed instanceof DrizzleQueryError ? failed.cause : failed;
  const { code, constraint, table, severity } = (database ?? {}) as Partial<
    Record<'code' | 'constraint' | 'table' | 'severity', string>
  >;
  const fields = Object.entries({
    Migration: migration,
    Code: code,
    Constraint: constraint,
    Tabelle: table,
  })
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name} ${value ?? ''}`);
  // Eigene Meldungen und Verbindungsfehler kommen nicht aus der Datenbank.
  if (severity === undefined && !(failed instanceof DrizzleQueryError) && failed instanceof Error) {
    fields.push(maskText(failed.message));
  }
  return `Datenbank-Einrichtung gescheitert: ${fields.join(', ')}`;
}

/** Führt alle offenen Migrationen aus. Die Verbindung muss als migrator laufen. */
export async function runMigrations(connection: pg.PoolConfig): Promise<void> {
  const pool = new pg.Pool({ ...connection, max: 1 });
  keepAlive(pool);
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
  } catch (error) {
    throw new MigrationError(await failedMigration(pool, error), error);
  } finally {
    await pool.end();
  }
}
