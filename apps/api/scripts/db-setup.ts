/**
 * Rollen anlegen und Migrationen ausführen.
 *
 *   pnpm --filter @gt/api db:setup
 *
 * Braucht DATABASE_ADMIN_URL (Superuser), MIGRATOR_PASSWORD, API_DB_PASSWORD
 * und AUTH_DB_PASSWORD.
 * Migriert wird als migrator, damit ihm Schema und Tabellen gehören.
 */
import pg from 'pg';
import { describeSetupError, runMigrations, setupRoles } from '../src/db/setup.ts';

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} fehlt`);
  }
  return value;
};

const adminUrl = required('DATABASE_ADMIN_URL');
const migratorPassword = required('MIGRATOR_PASSWORD');
const apiPassword = required('API_DB_PASSWORD');
const authPassword = required('AUTH_DB_PASSWORD');

try {
  const admin = new pg.Client({ connectionString: adminUrl });
  // Ein 'error' ohne Handler gäbe den ganzen Fehler samt Detail aus.
  admin.on('error', () => undefined);
  await admin.connect();
  try {
    await setupRoles(admin, {
      passwords: { migrator: migratorPassword, api: apiPassword, auth: authPassword },
    });
  } finally {
    await admin.end();
  }

  const migratorUrl = new URL(adminUrl);
  migratorUrl.username = 'migrator';
  migratorUrl.password = migratorPassword;
  await runMigrations({ connectionString: migratorUrl.toString() });

  process.stdout.write('Rollen und Migrationen sind aktuell.\n');
} catch (error) {
  process.stderr.write(`${describeSetupError(error)}\n`);
  process.exitCode = 1;
}
