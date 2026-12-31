/**
 * Stündliches Aufräumen alter Daten mit IP-Adressen und Codes (#110). Was
 * genau gelöscht wird, steht in der Migration 0029 (app.aufraeumen). Dazu die
 * abgelaufenen Abdrücke gesperrter Adressen (#295).
 */
import { lte, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from './db/client.ts';
import { bannedEmail } from './db/schema/index.ts';
import { loggableError } from './log.ts';

const EINE_STUNDE = 60 * 60 * 1000;

export async function cleanUp(db: Database): Promise<void> {
  await db.execute(sql`SELECT app.aufraeumen()`);
  await db.delete(bannedEmail).where(lte(bannedEmail.expiresAt, sql`now()`));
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
