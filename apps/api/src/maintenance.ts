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

export async function cleanUp(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    // true: gilt nur bis zum Ende dieser Transaktion.
    await tx.execute(sql`select set_config('statement_timeout', ${CLEANUP_TIMEOUT}, true)`);
    await tx.execute(sql`SELECT app.aufraeumen()`);
  });
}

/** Startet sofort und dann stündlich. Gibt eine Funktion zum Anhalten zurück. */
export function startMaintenance(db: Database, log: FastifyBaseLogger): () => void {
  const run = () => {
    cleanUp(db).catch((error: unknown) => {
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
