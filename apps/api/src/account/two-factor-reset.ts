/**
 * Setzt die Zwei-Faktor-Anmeldung eines Kontos zurück, wenn Authenticator und
 * Ersatzcodes verloren sind (#309). Nur für den Betreiber
 * (scripts/zwei-faktor-ruecksetzen.ts), die API bindet das nicht ein. Braucht
 * die Verbindung als Rolle migrator.
 */
import { and, count, eq, isNotNull, ne, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  account,
  auditLog,
  session,
  twoFactor,
  user,
  userRole,
  verification,
} from '../db/schema/index.ts';
import { greeting, type MailMessage } from '../mail.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isAccountId = (value: string): boolean => UUID.test(value);

/**
 * So lange laufen Anmeldung und Passwortänderung höchstens noch nach, auch mit
 * der Abfrage bei Have I Been Pwned.
 */
export const SETTLE_MS = 5000;

export interface AccountState {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  roles: string[];
  twoFactor: boolean;
  sessions: number;
  /** Danach gäbe es keinen Admin mehr. */
  lastAdmin: boolean;
}

/** Wer das Konto geprüft und zurückgesetzt hat, für das Protokoll. */
export interface ResetRecord {
  by: string;
  checkedBy: string;
  check: 'rueckruf' | 'persoenlich';
}

/** Sucht nach Konto-ID oder E-Mail-Adresse. */
export async function findAccount(
  db: Database,
  reference: string,
): Promise<AccountState | undefined> {
  const wanted = reference.trim().toLowerCase();
  const [found] = await db
    .select()
    .from(user)
    .where(UUID.test(wanted) ? eq(user.id, wanted) : eq(user.email, wanted));
  if (found === undefined) return undefined;
  const roles = await db
    .select({ role: userRole.role })
    .from(userRole)
    .where(eq(userRole.userId, found.id));
  const [sessions] = await db
    .select({ n: count() })
    .from(session)
    .where(eq(session.userId, found.id));
  const [otherAdmins] = await db
    .select({ n: count() })
    .from(userRole)
    .where(and(eq(userRole.role, 'admin'), ne(userRole.userId, found.id)));
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    emailVerified: found.emailVerified,
    roles: roles.map((row) => row.role).sort(),
    twoFactor: found.twoFactorEnabled === true,
    sessions: sessions?.n ?? 0,
    lastAdmin: roles.some((row) => row.role === 'admin') && (otherAdmins?.n ?? 0) === 0,
  };
}

/**
 * Alles oder nichts. Das Passwort fällt mit weg: Better Auth lehnt ein Konto
 * ohne Hash wie ein falsches Passwort ab, und „Passwort vergessen“ setzt ein
 * neues. Wer das alte Passwort kennt, kommt so nicht an die neue Einrichtung.
 * Gibt die entzogenen Rollen zurück.
 */
export async function resetTwoFactor(
  db: Database,
  userId: string,
  record: ResetRecord,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    // Sync-Sperre des Nutzers vor allen Zeilen (ADR 0008).
    await tx.execute(sql`select pg_advisory_xact_lock(app.sync_lock_key(${userId}::uuid))`);
    const revoked = await tx
      .delete(userRole)
      .where(eq(userRole.userId, userId))
      .returning({ role: userRole.role });
    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(twoFactor).where(eq(twoFactor.userId, userId));
    await tx
      .update(user)
      .set({ twoFactorEnabled: false, updatedAt: sql`now()` })
      .where(eq(user.id, userId));
    await tx
      .update(account)
      .set({ password: null, updatedAt: sql`now()` })
      .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')));
    // Offene Schritte: Zwei-Faktor-Abfrage samt Fehlversuchen, vertraute Geräte,
    // Links zum Zurücksetzen des Passworts. Die Fehlversuche tragen nicht die
    // Konto-ID, nur den Namen der Abfrage.
    await tx.delete(verification).where(
      sql`${verification.value} = ${userId} or ${verification.identifier} in (
        select '2fa-attempts-' || identifier from ${verification} where value = ${userId})`,
    );
    await tx.insert(auditLog).values({
      action: 'zwei_faktor_zurueckgesetzt',
      targetType: 'user',
      targetId: userId,
      meta: {
        via: 'skript',
        durch: record.by,
        geprueft_durch: record.checkedBy,
        pruefweg: record.check,
        entzogen: revoked.map((row) => row.role).sort(),
      },
    });
    return revoked.map((row) => row.role).sort();
  });
}

/**
 * Eine Anfrage, die beim Zurücksetzen schon lief, kann danach noch eine Sitzung
 * oder ein Passwort schreiben. Nach SETTLE_MS aufrufen, entfernt beides.
 */
export async function removeLateWrites(
  db: Database,
  userId: string,
): Promise<{ sessions: number; password: boolean }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(app.sync_lock_key(${userId}::uuid))`);
    const sessions = await tx
      .delete(session)
      .where(eq(session.userId, userId))
      .returning({ id: session.id });
    const passwords = await tx
      .update(account)
      .set({ password: null, updatedAt: sql`now()` })
      .where(
        and(
          eq(account.userId, userId),
          eq(account.providerId, 'credential'),
          isNotNull(account.password),
        ),
      )
      .returning({ id: account.id });
    return { sessions: sessions.length, password: passwords.length > 0 };
  });
}

export function resetNotice(
  state: AccountState,
  replyTo: string,
  revoked: readonly string[],
): MailMessage {
  const roles =
    revoked.length === 0 ? '' : ' Trainer- und Adminrechte bekommst du erst danach zurück.';
  return {
    to: state.email,
    replyTo,
    subject: 'Deine Anmeldung wurde zurückgesetzt',
    text: `${greeting(state.emailVerified ? state.name : '')}\n\ndie Zwei-Faktor-Anmeldung deines Kontos bei Goldstein Training wurde zurückgesetzt. Dein bisheriges Passwort gilt nicht mehr. Setze über „Passwort vergessen“ ein neues und richte Zwei-Faktor danach neu ein.${roles}\n\nWarst du das nicht, antworte sofort auf diese E-Mail.\n\nGoldstein Personal Training`,
  };
}
