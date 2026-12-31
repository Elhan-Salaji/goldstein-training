/** Gemeinsames der Betreiber-Skripte: Einstellungen, Verbindung, Fehlerausgabe. */
import { createDatabase, type DatabaseHandle } from '../db/client.ts';

class MissingSetting extends Error {}

export const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new MissingSetting(`${name} fehlt`);
  return value;
};

/** Als Rolle migrator, wie konto-loeschen.ts. */
export function operatorDatabase(): DatabaseHandle {
  const url = new URL(required('DATABASE_ADMIN_URL'));
  url.username = 'migrator';
  url.password = required('MIGRATOR_PASSWORD');
  return createDatabase(url.toString(), { max: 1 });
}

/**
 * Nur Code oder eigener Text. Fehlermeldungen von Datenbank und URL-Parser
 * enthalten Adressen und Zugangsdaten.
 */
export function reason(error: unknown): string {
  if (error instanceof MissingSetting) return error.message;
  const { code, cause } = error as { code?: unknown; cause?: { code?: unknown } };
  const found = cause?.code ?? code;
  return typeof found === 'string' ? `Code ${found}` : 'unbekannter Fehler';
}
