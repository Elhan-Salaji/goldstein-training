/**
 * Höchstzahl an Mails je Zieladresse, unabhängig von der IP. Die Zähler liegen
 * in der Tabelle rate_limit von Better Auth, die Adresse steht nur als HMAC darin.
 */
import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { rateLimit } from '../db/schema/index.ts';

/** Je Art getrennt: Wer mit Registrierungen flutet, sperrt das Zurücksetzen nicht. */
export type MailKind = 'bestaetigung' | 'konto-vorhanden' | 'passwort';

export const MAILS_PER_WINDOW = 3;
export const MAIL_WINDOW_MS = 60 * 60 * 1000;

export function createMailLimit(db: Database, secret: string) {
  /** Zählt den Versuch und sagt, ob die Mail noch raus darf. */
  return async (kind: MailKind, email: string): Promise<boolean> => {
    const hash = createHmac('sha256', `${secret}:mail-to`)
      .update(email.toLowerCase())
      .digest('hex')
      .slice(0, 32);
    const now = Date.now();
    // last_request hält hier das Ende des Fensters, nicht den letzten Aufruf.
    // Better Auth löscht Zeilen, deren Wert älter ist als sein längstes Fenster
    // (60 s), app.aufraeumen() nach einem Tag. So überlebt der Zähler sein Fenster.
    const expired = sql`${rateLimit.lastRequest} <= ${now}`;
    const [row] = await db
      .insert(rateLimit)
      .values({ key: `mail:${kind}:${hash}`, count: 1, lastRequest: now + MAIL_WINDOW_MS })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: sql`case when ${expired} then excluded.last_request else ${rateLimit.lastRequest} end`,
        },
      })
      .returning({ count: rateLimit.count });
    return row !== undefined && row.count <= MAILS_PER_WINDOW;
  };
}
