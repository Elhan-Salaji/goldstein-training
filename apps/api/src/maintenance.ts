/**
 * Stündliches Aufräumen alter Daten mit IP-Adressen und Codes (#110). Was
 * genau gelöscht wird, steht in der Migration 0029 (app.aufraeumen).
 */
import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from './db/client.ts';
import { loggableError } from './log.ts';

const EINE_STUNDE = 60 * 60 * 1000;
/**
 * Eigenes Limit statt der 15 s für Anfragen (APP_TIMEOUTS): Nach viel Zulauf
 * darf das Löschen dauern, sonst bräche es jede Stunde ab und käme nie durch.
 */
const CLEANUP_TIMEOUT = '5min';

/** Zähler je Block, damit jede Sperre nur kurz hält. */
const BATCH = 1000;

/**
 * Alte Zähler vorab und als Rolle auth, jeder Block in eigener Transaktion.
 * Sonst hielte app.aufraeumen ihre Sperren bis zu ihrem Ende, und Anmeldungen
 * mit denselben Schlüsseln belegten so lange alle Verbindungen. 23 statt 24
 * Stunden: Die Funktion findet danach keine Zähler mehr. Gesperrte Zeilen zählt
 * gerade jemand weiter, sie werden übersprungen.
 */
async function deleteOldCounters(authDb: Database): Promise<void> {
  let deleted: number;
  do {
    const result = await authDb.execute(sql`
      DELETE FROM rate_limit WHERE id IN (
        SELECT id FROM rate_limit
        WHERE last_request < (extract(epoch FROM now() - interval '23 hours') * 1000)::bigint
        LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)`);
    deleted = result.rowCount ?? 0;
  } while (deleted === BATCH);
}

export async function cleanUp(db: Database, authDb: Database): Promise<void> {
  await deleteOldCounters(authDb);
  await db.transaction(async (tx) => {
    // true: gilt nur bis zum Ende dieser Transaktion.
    await tx.execute(sql`select set_config('statement_timeout', ${CLEANUP_TIMEOUT}, true)`);
    await tx.execute(sql`SELECT app.aufraeumen()`);
  });
}

/** Startet sofort und dann stündlich. Gibt eine Funktion zum Anhalten zurück. */
export function startMaintenance(
  db: Database,
  authDb: Database,
  log: FastifyBaseLogger,
): () => void {
  const run = () => {
    cleanUp(db, authDb).catch((error: unknown) => {
      log.error({ err: loggableError(error) }, 'Aufräumen fehlgeschlagen');
    });
  };
  run();
  const timer = setInterval(run, EINE_STUNDE);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
