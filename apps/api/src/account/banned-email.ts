/**
 * Löscht sich ein gesperrtes Konto, bliebe die Sperre ohne Wirkung: Dieselbe
 * Adresse könnte sich sofort neu registrieren. Darum bleibt ein HMAC der Adresse
 * mit Ablaufdatum, sonst nichts (#295). Aufgeräumt wird er in maintenance.ts.
 */
import { createHmac } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client.ts';
import { bannedEmail } from '../db/schema/index.ts';

/** "+Zusatz" führt ins selbe Postfach und zählt als dieselbe Adresse. */
const normalized = (email: string): string =>
  email
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*(?=@)/, '');

const hashOf = (secret: string, email: string): string =>
  createHmac('sha256', `${secret}:banned-email`).update(normalized(email)).digest('hex');

/**
 * Vermerkt die Adresse, wenn das Konto gesperrt ist. Muss in der
 * Löschtransaktion vor dem Löschen laufen, danach ist die Sperre mit weg.
 * Sperren haben keine Befristung, der Eintrag gilt ein Jahr.
 */
export async function keepIfBanned(
  tx: Transaction,
  secret: string,
  account: { id: string; email: string },
): Promise<void> {
  await tx.execute(sql`
    insert into ${bannedEmail} (email_hmac, expires_at)
    select ${hashOf(secret, account.email)}, now() + interval '1 year'
    where app.is_banned(${account.id}::uuid)
    on conflict (email_hmac) do update
      set expires_at = greatest(banned_email.expires_at, excluded.expires_at)`);
}

export async function isBlockedEmail(
  db: Database | Transaction,
  secret: string,
  email: string,
): Promise<boolean> {
  const [found] = await db
    .select({ expiresAt: bannedEmail.expiresAt })
    .from(bannedEmail)
    .where(
      and(eq(bannedEmail.emailHmac, hashOf(secret, email)), gt(bannedEmail.expiresAt, sql`now()`)),
    );
  return found !== undefined;
}

/** Nach erfolgreicher Beschwerde oder Widerspruch (Art. 17, 21 DSGVO). false: Es gab keinen. */
export async function removeBannedEmail(
  tx: Transaction,
  secret: string,
  email: string,
): Promise<boolean> {
  const removed = await tx
    .delete(bannedEmail)
    .where(eq(bannedEmail.emailHmac, hashOf(secret, email)))
    .returning({ expiresAt: bannedEmail.expiresAt });
  return removed.length > 0;
}
