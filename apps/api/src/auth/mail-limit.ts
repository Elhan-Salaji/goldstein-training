/**
 * Höchstzahl an Mails je Zieladresse, unabhängig von der IP. Die Zähler liegen
 * in der Tabelle rate_limit von Better Auth, die Adresse steht nur als HMAC darin.
 */
import { createHmac } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { rateLimit } from '../db/schema/index.ts';

/** Je Art getrennt: Wer mit Registrierungen flutet, sperrt das Zurücksetzen nicht. */
export type MailKind = 'bestaetigung' | 'konto-vorhanden' | 'passwort';

export const MAILS_PER_WINDOW = 3;
export const MAIL_WINDOW_MS = 60 * 60 * 1000;

/**
 * "+tag" führt ins selbe Postfach: Alle Zusätze teilen sich einen Zähler, sonst
 * gäbe es je Zusatz neue Mails. Die Adresse ohne Zusatz zählt getrennt, damit
 * niemand mit "opfer+x@" deren Mails aufbraucht. Gilt nicht für die Zustellung.
 */
const counted = (email: string): string => email.toLowerCase().replace(/\+[^@]*(?=@)/, '+');

/** Gibt den Platz zurück, wenn die Mail nicht rausging. */
export type Release = () => Promise<void>;

export function createMailLimit(db: Database, secret: string) {
  /** Belegt einen Platz im Fenster. null: Die Grenze ist erreicht. */
  return async (kind: MailKind, email: string): Promise<Release | null> => {
    const hash = createHmac('sha256', `${secret}:mail-to`)
      .update(counted(email))
      .digest('hex')
      .slice(0, 32);
    const key = `mail:${kind}:${hash}`;
    const now = Date.now();
    // last_request hält hier das Ende des Fensters, nicht den letzten Aufruf.
    // Better Auth löscht Zeilen, deren Wert älter ist als sein längstes Fenster
    // (60 s), app.aufraeumen() nach einem Tag. So überlebt der Zähler sein Fenster.
    const expired = sql`${rateLimit.lastRequest} <= ${now}`;
    const [row] = await db
      .insert(rateLimit)
      .values({ key, count: 1, lastRequest: now + MAIL_WINDOW_MS })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: sql`case when ${expired} then excluded.last_request else ${rateLimit.lastRequest} end`,
        },
        // An der Grenze nicht weiterzählen, sonst gäbe Zurückgeben nichts frei.
        setWhere: sql`${expired} or ${rateLimit.count} < ${MAILS_PER_WINDOW}`,
      })
      .returning({ windowEnd: rateLimit.lastRequest });
    if (row === undefined) return null;
    return async () => {
      // Nur im selben Fenster und nie unter 0.
      await db
        .update(rateLimit)
        .set({ count: sql`greatest(${rateLimit.count} - 1, 0)` })
        .where(and(eq(rateLimit.key, key), eq(rateLimit.lastRequest, row.windowEnd)));
    };
  };
}
