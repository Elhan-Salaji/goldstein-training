/**
 * Aufräumen beim Löschen eines Kontos. Die Datenbankzeilen löscht Postgres
 * über ON DELETE CASCADE, die Bilddateien liegen außerhalb und werden hier
 * entfernt. Zuerst merken, nach dem erfolgreichen Löschen entfernen: Scheitert
 * das Löschen, bleiben die Dateien erhalten.
 */
import { eq } from 'drizzle-orm';
import type { AccountCleanup } from '../auth/auth.ts';
import { asUser, type Database } from '../db/client.ts';
import { media } from '../db/schema/index.ts';
import type { MediaStorage } from '../media/storage.ts';

export function mediaCleanup(db: Database, storage: MediaStorage): AccountCleanup {
  const pending = new Map<string, string[]>();
  return {
    async before(userId) {
      const rows = await asUser(db, userId, (tx) =>
        tx.select({ id: media.id }).from(media).where(eq(media.ownerId, userId)),
      );
      pending.set(
        userId,
        rows.map((row) => row.id),
      );
    },
    async after(userId) {
      const ids = pending.get(userId) ?? [];
      pending.delete(userId);
      for (const id of ids) await storage.remove(id);
    },
  };
}
