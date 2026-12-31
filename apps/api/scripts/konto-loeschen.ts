/**
 * Löscht ein Konto auf Anfrage per E-Mail (#111, Seite /konto-loeschen/), zum
 * Beispiel wenn jemand gesperrt ist oder die App nicht mehr hat. Löscht dasselbe
 * wie „Konto löschen“ in der App: die Datenbank über ON DELETE CASCADE, dazu die
 * Bilddateien des Kontos.
 *
 *   docker compose run --rm werkzeug node scripts/konto-loeschen.ts <email> <email>
 *
 * Die Adresse steht zweimal da, als Schutz gegen Tippfehler. Vorher prüfen, dass
 * die Anfrage wirklich von dieser Adresse kam. Braucht DATABASE_ADMIN_URL,
 * MIGRATOR_PASSWORD und MEDIA_DIR, bei einem gesperrten Konto auch
 * BETTER_AUTH_SECRET für den Abdruck der Adresse (#295).
 */
import { eq, sql } from 'drizzle-orm';
import { keepIfBanned } from '../src/account/banned-email.ts';
import { createDatabase } from '../src/db/client.ts';
import { auditLog, media, user } from '../src/db/schema/index.ts';
import { FileStorage } from '../src/media/storage.ts';

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} fehlt`);
  return value;
};

const [email, repeated] = process.argv.slice(2).map((value) => value.trim().toLowerCase());
if (email === undefined || email === '' || email !== repeated) {
  process.stderr.write('Aufruf: konto-loeschen <email> <email> (zweimal dieselbe Adresse)\n');
  process.exit(2);
}

const migratorUrl = new URL(required('DATABASE_ADMIN_URL'));
migratorUrl.username = 'migrator';
migratorUrl.password = required('MIGRATOR_PASSWORD');
const { db, pool } = createDatabase(migratorUrl.toString(), { max: 1 });
const storage = new FileStorage(required('MEDIA_DIR'));

try {
  const [found] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (found === undefined) throw new Error(`Kein Konto mit ${email}`);
  const files = await db.select({ id: media.id }).from(media).where(eq(media.ownerId, found.id));
  const ban = await db.execute<{ banned: boolean }>(
    sql`select app.is_banned(${found.id}::uuid) as banned`,
  );
  // Vor dem Löschen: Ohne Schlüssel bliebe die Sperre ohne Wirkung.
  const secret = ban.rows[0]?.banned === true ? required('BETTER_AUTH_SECRET') : undefined;
  await db.transaction(async (tx) => {
    // Erst die Sync-Sperren, dann die Zeilen (ADR 0019).
    await tx.execute(sql`select app.lock_for_account_deletion(${found.id}::uuid)`);
    if (secret !== undefined) await keepIfBanned(tx, secret, { id: found.id, email });
    await tx.delete(user).where(eq(user.id, found.id));
    // Ohne Adresse im Protokoll: Nach der Löschung soll nichts mehr auf die Person zeigen.
    await tx.insert(auditLog).values({
      action: 'konto.geloescht_auf_anfrage',
      targetType: 'user',
      targetId: found.id,
    });
  });
  for (const file of files) await storage.remove(file.id);
  process.stdout.write(`Konto gelöscht (${String(files.length)} Bilddateien entfernt).\n`);
} finally {
  await pool.end();
}
