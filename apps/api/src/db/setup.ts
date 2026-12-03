/**
 * Datenbankrollen und Migrationen (ADR 0007).
 *
 * - migrator: besitzt Schema und Tabellen, führt Migrationen aus. Nur beim Deploy.
 * - api: liest und schreibt Daten, besitzt nichts, hat kein BYPASSRLS.
 *   Für sie gelten alle RLS-Policies.
 * - auth: nur für Better Auth. Sieht Sessions, Passwort-Hashes und
 *   2FA-Geheimnisse, sonst nichts.
 */
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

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

/** Führt alle offenen Migrationen aus. Die Verbindung muss als migrator laufen. */
export async function runMigrations(connection: pg.PoolConfig): Promise<void> {
  const pool = new pg.Pool({ ...connection, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
