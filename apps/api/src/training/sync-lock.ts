import { sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';

/**
 * Holt die Sync-Sperre des Nutzers (siehe Migration 0021), bis die Transaktion
 * endet. Wer eine Zeile ändert, holt sie ohnehin im Trigger. Vorab geholt, kann
 * zwischen Lesen und Schreiben niemand dazwischenkommen, und alle sperren in
 * derselben Reihenfolge: erst den Nutzer, dann die Zeile.
 */
export async function lockSync(tx: Transaction, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(app.sync_lock_key(${userId}::uuid))`);
}
