/**
 * Stündliches Aufräumen alter Daten mit IP-Adressen und Codes (#110). Was
 * genau gelöscht wird, steht in der Migration 0029, die Blöcke in 0040
 * (app.aufraeumen).
 */
import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from './db/client.ts';
import { loggableError } from './log.ts';

const EINE_STUNDE = 60 * 60 * 1000;

/** Obergrenze je Lauf: 200 Blöcke zu 500 Zeilen, der Rest kommt eine Stunde später. */
const BLOECKE_JE_LAUF = 200;

/** Ein Block in eigener Transaktion. Wahr, solange noch etwas übrig sein kann. */
async function cleanUpBlock(db: Database): Promise<boolean> {
  const result = await db.execute<{ more: boolean }>(sql`SELECT app.aufraeumen() AS more`);
  return result.rows[0]?.more === true;
}

export async function cleanUp(db: Database, blocks = BLOECKE_JE_LAUF): Promise<void> {
  for (let done = 0; done < blocks; done += 1) {
    if (!(await cleanUpBlock(db))) return;
  }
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
