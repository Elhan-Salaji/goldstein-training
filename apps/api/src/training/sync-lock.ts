import { sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';

/**
 * Sperrt den Nutzer bis zum Ende der Transaktion: erst seine Kontozeile (gegen
 * die Kontolöschung), dann seine Sync-Sperre (app.lock_user, ADR 0019). Wer
 * vorhandene Zeilen ändert, ruft das zuerst auf: erst der Nutzer, dann die
 * Zeile. false, wenn es das Konto nicht mehr gibt.
 */
export async function lockSync(tx: Transaction, userId: string): Promise<boolean> {
  const result = await tx.execute<{ found: boolean }>(
    sql`select app.lock_user(${userId}::uuid) as found`,
  );
  return result.rows[0]?.found === true;
}
