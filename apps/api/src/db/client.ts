import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { logError } from '../log.ts';
import * as schema from './schema/index.ts';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface DatabaseHandle {
  db: Database;
  pool: pg.Pool;
}

/**
 * Ohne Handler beendet ein 'error' den Prozess, etwa wenn PostgreSQL beim
 * Deploy neu startet. Der Pool ersetzt tote Verbindungen selbst.
 */
export function keepAlive(pool: pg.Pool): void {
  // Ruhende Verbindungen.
  pool.on('error', (error) => {
    logError('Datenbankverbindung verloren', error);
  });
  // Ausgeliehene: Die laufende Abfrage scheitert und wird dort geloggt.
  pool.on('connect', (client) => {
    client.on('error', () => undefined);
  });
}

export function createDatabase(
  connectionString: string,
  options: pg.PoolConfig = {},
): DatabaseHandle {
  const pool = new pg.Pool({ connectionString, max: 10, ...options });
  keepAlive(pool);
  return { db: drizzle({ client: pool, schema, casing: 'snake_case' }), pool };
}

/**
 * Grenzen für die Pools der laufenden API: Aufbau 5 s, je Abfrage 15 s in
 * PostgreSQL. query_timeout greift, wenn keine Antwort mehr ankommt. Migrationen
 * und Werkzeuge nehmen createDatabase und haben keine Grenze.
 */
export const APP_TIMEOUTS = {
  connectionTimeoutMillis: 5000,
  statement_timeout: 15_000,
  query_timeout: 20_000,
};

export function createAppDatabase(
  connectionString: string,
  options: pg.PoolConfig = {},
): DatabaseHandle {
  return createDatabase(connectionString, { ...APP_TIMEOUTS, ...options });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Führt fn in einer Transaktion als dieser Nutzer aus. Die RLS-Policies sehen
 * den Wert über app.current_user_id(). Er gilt nur bis zum Ende der
 * Transaktion (set_config mit is_local = true), Pool-Verbindungen behalten
 * ihn also nicht.
 */
export async function asUser<T>(
  db: Database,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  if (!UUID.test(userId)) {
    throw new Error('Ungültige Nutzer-ID');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}
