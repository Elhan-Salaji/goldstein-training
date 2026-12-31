/**
 * Anmeldung mit Better Auth (ADR 0005, 0006).
 *
 * Better Auth bekommt eine eigene Datenbankverbindung als Rolle "auth".
 * Nur diese Rolle sieht Sessions, Passwort-Hashes und 2FA-Geheimnisse.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, randomUUIDv7 } from 'node:crypto';
import { NAME_MESSAGE, userNameSchema } from '@gt/contracts';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer, haveIBeenPwned } from 'better-auth/plugins';
import { sql } from 'drizzle-orm';
import { twoFactor as twoFactorPlugin } from 'better-auth/plugins/two-factor';
import { type Config, webAppUrl } from '../config.ts';
import type { Database, Transaction } from '../db/client.ts';
import { authLog, logError } from '../log.ts';
import { isBlockedEmail, keepIfBanned } from '../account/banned-email.ts';
import { createOutbox, type Outbox } from '../outbox.ts';
import {
  account,
  auditLog,
  rateLimit,
  session,
  twoFactor,
  user,
  verification,
} from '../db/schema/index.ts';
import { greeting, MailError, type Mailer, type MailMessage } from '../mail.ts';
import { bannedDeletion } from './banned-deletion.ts';
import { createMailLimit, type MailKind } from './mail-limit.ts';
import { hashPassword, verifyPassword } from './password.ts';

/** Diesen Header setzt nur unser Fastify-Handler, Werte vom Client werden ersetzt. */
export const CLIENT_IP_HEADER = 'x-gt-client-ip';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

// Feste Adresse wie in community/notices.ts, eine Variable dafür gibt es nicht.
const PRIVACY_URL = 'https://goldsteinpt.de/datenschutzerklarung/';

export interface AuthDependencies {
  config: Config;
  /** Verbindung als Rolle auth. */
  db: Database;
  mailer: Mailer;
  /** Rate Limit von Better Auth. In Tests aus, damit viele Anmeldungen möglich sind. */
  rateLimit?: boolean;
  /** Aufräumen außerhalb der Datenbank beim Löschen eines Kontos (z. B. Bilddateien). */
  accountCleanup?: AccountCleanup;
  /** Versand der Mails. Ohne Angabe neben der Anfrage. */
  outbox?: Outbox;
}

export interface AccountCleanup {
  /** Vor dem Löschen: merkt sich, was danach entfernt werden muss. */
  before(userId: string): Promise<void>;
  /** Nach dem Löschen der Datenbankzeilen. */
  after(userId: string): Promise<void>;
}

/**
 * Merkt sich die laufende Transaktion, damit ein Hook darin eigene Anweisungen
 * ausführen kann. Better Auth reicht sie selbst nicht heraus.
 */
function trackTransactions(db: Database) {
  const current = new AsyncLocalStorage<Transaction>();
  const tracked = new Proxy(db, {
    get(target, property) {
      if (property === 'transaction') {
        return <T>(fn: (tx: Transaction) => Promise<T>) =>
          target.transaction((tx) => current.run(tx, () => fn(tx)));
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? (value.bind(target) as unknown) : value;
    },
  });
  return { db: tracked, transaction: () => current.getStore() };
}

export function createAuth({
  config,
  db,
  mailer,
  rateLimit: limit = true,
  accountCleanup,
  outbox = createOutbox(),
}: AuthDependencies) {
  const ipHash = (ip: string | null | undefined): string | null =>
    ip
      ? createHmac('sha256', `${config.BETTER_AUTH_SECRET}:audit-ip`)
          .update(ip)
          .digest('hex')
          .slice(0, 32)
      : null;

  const audit = async (
    action: string,
    actorId: string | null,
    ip?: string | null,
  ): Promise<void> => {
    await db.insert(auditLog).values({
      action,
      actorId,
      targetType: 'user',
      targetId: actorId,
      ipHash: ipHash(ip),
    });
  };

  const reserveMail = createMailLimit(db, config.BETTER_AUTH_SECRET);
  // Über dem Limit passiert nichts, die Antwort nach außen bleibt dieselbe.
  const deliver = async (mail: MailMessage, kind?: MailKind): Promise<void> => {
    await outbox.run(async () => {
      const release = kind === undefined ? undefined : await reserveMail(kind, mail.to);
      if (release === null) return;
      try {
        await mailer.send(mail);
      } catch (error) {
        // Nur zurückzählen, wenn sicher nichts ankam, sonst hebt jeder Abbruch
        // nach der Übergabe die Grenze auf.
        if (error instanceof MailError && error.notSent) {
          await release?.().catch((failed: unknown) => {
            logError('Mail-Zähler nicht zurückgesetzt', failed);
          });
        }
        throw error;
      }
    });
  };
  // Das Ziel des Links legt der Server fest, nicht wer die Mail anfordert: Jede
  // Mail führt in die App, und im Link steht kein fremder Text.
  const appUrl = webAppUrl(config);
  const toApp = (link: string, path: string): string => {
    const url = new URL(link);
    url.searchParams.set('callbackURL', `${appUrl}${path}`);
    return url.href;
  };
  // Eine unbestätigte Adresse kann fremd sein: dort kein frei gewählter Name.
  const greetingFor = (u: { name: string; emailVerified: boolean }) =>
    greeting(u.emailVerified ? u.name : '');

  const tracked = trackTransactions(db);

  const isBanned = async (userId: string): Promise<boolean> => {
    const result = await db.execute<{ banned: boolean }>(
      sql`select app.is_banned(${userId}::uuid) as banned`,
    );
    return result.rows[0]?.banned === true;
  };
  const beforeDeletion = async (userId: string): Promise<void> => {
    await accountCleanup?.before(userId);
  };
  const afterDeletion = async (u: { id: string; email: string; name: string }): Promise<void> => {
    await accountCleanup?.after(u.id);
    await audit('konto_geloescht', u.id);
    await deliver({
      to: u.email,
      subject: 'Dein Konto wurde gelöscht',
      text: `${greeting(u.name)}\n\ndein Konto bei Goldstein Training wurde mit deinen Trainingsdaten gelöscht. Was bleibt, steht unter https://goldsteinpt.de/konto-loeschen/. Wenn du das nicht warst, melde dich bitte unter info@goldsteinpt.de.\n\nGoldstein Personal Training`,
    });
  };

  return betterAuth({
    appName: 'Goldstein Training',
    baseURL: config.PUBLIC_API_URL,
    basePath: '/api/auth',
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: config.WEB_ORIGINS,
    telemetry: { enabled: false },
    // Kein level setzen: Sonst schreibt Better Auth Meldungen am Logger vorbei.
    logger: { log: authLog },
    // Ohne das schreibt der Router von Better Auth unerwartete Fehler roh mit
    // console.error. So landen sie im Fehler-Handler von Fastify.
    onAPIError: { throw: true },
    database: drizzleAdapter(tracked.db, {
      provider: 'pg',
      schema: { user, session, account, verification, twoFactor, rateLimit },
      // Reset, Widerruf und neues Passwort gelingen oder scheitern gemeinsam.
      transaction: true,
    }),
    advanced: {
      // IDs vergibt die Datenbank (uuidv7()).
      database: { generateId: false },
      cookiePrefix: 'gt',
      useSecureCookies: config.PUBLIC_API_URL.startsWith('https://'),
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      // NIST SP 800-63B: Länge statt Zeichenregeln, Abgleich mit geleakten Passwörtern.
      minPasswordLength: 12,
      maxPasswordLength: 128,
      password: { hash: hashPassword, verify: verifyPassword },
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * MINUTE,
      sendResetPassword: ({ user: u, url }) =>
        deliver(
          {
            to: u.email,
            subject: 'Passwort zurücksetzen',
            text: `${greetingFor(u)}\n\nüber diesen Link setzt du ein neues Passwort für Goldstein Training:\n${toApp(url, '/passwort-neu')}\n\nDer Link gilt eine Stunde. Wenn du das nicht angefordert hast, ignoriere diese Mail. Dein Passwort bleibt dann unverändert.\n\nGoldstein Personal Training`,
          },
          'passwort',
        ),
      onPasswordReset: ({ user: u }) => audit('passwort_zurueckgesetzt', u.id),
      // Die erfundene ID bei vergebener Adresse sieht aus wie eine echte aus der
      // Datenbank, sonst verrät ihre Form, dass nichts angelegt wurde.
      customSyntheticUser: ({ coreFields, additionalFields }) => ({
        ...coreFields,
        // Feld des Zwei-Faktor-Plugins, ein neues Konto hat es auch.
        twoFactorEnabled: false,
        ...additionalFields,
        id: randomUUIDv7(),
      }),
      // Registrierung mit bekannter Adresse: gleiche Antwort wie bei neuer Adresse,
      // der Inhaber bekommt einen Hinweis statt einer zweiten Bestätigung.
      onExistingUserSignUp: ({ user: u }) =>
        deliver(
          {
            to: u.email,
            subject: 'Du hast schon ein Konto',
            text: `${greetingFor(u)}\n\njemand wollte mit deiner E-Mail-Adresse ein neues Konto bei Goldstein Training anlegen. Du hast schon eins. Wenn du dein Passwort vergessen hast, setze es in der App zurück.\n\nGoldstein Personal Training`,
          },
          'konto-vorhanden',
        ),
    },
    emailVerification: {
      sendOnSignUp: true,
      // Anmeldeversuch mit unbestätigter Adresse schickt einen neuen Link.
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: 60 * MINUTE,
      sendVerificationEmail: ({ user: u, url }) =>
        deliver(
          {
            to: u.email,
            subject: 'Bitte bestätige deine E-Mail-Adresse',
            text: `${greetingFor(u)}\n\nbitte bestätige deine E-Mail-Adresse für Goldstein Training:\n${toApp(url, '/e-mail-bestaetigt')}\n\nDer Link gilt eine Stunde. Wenn du dich nicht registriert hast, hat jemand anderes deine Adresse angegeben. Ignoriere diese Mail dann, wir löschen das Konto nach sieben Tagen. Mehr zum Datenschutz: ${PRIVACY_URL}\n\nGoldstein Personal Training`,
          },
          'bestaetigung',
        ),
    },
    user: {
      // Konto löschen in der App (Store-Pflicht, Art. 17 DSGVO). Mit Passwort oder
      // innerhalb von freshAge nach der Anmeldung. Die Datenbank löscht alle
      // Nutzerdaten über ON DELETE CASCADE mit.
      deleteUser: {
        enabled: true,
        beforeDelete: (u) => beforeDeletion(u.id),
        afterDelete: (u) => afterDeletion(u),
      },
    },
    session: {
      expiresIn: 7 * DAY,
      updateAge: DAY,
      // Passwort, 2FA und Konto löschen nur mit einer Anmeldung der letzten 5 Minuten.
      freshAge: 5 * MINUTE,
    },
    rateLimit: {
      enabled: limit,
      storage: 'database',
      window: MINUTE,
      max: 30,
      // Jede Registrierung schickt eine Mail an eine fremde oder eigene Adresse.
      customRules: {
        '/sign-up/email': { window: MINUTE, max: config.SIGN_UP_LIMIT_PER_MINUTE },
        // Prüft ein Passwort ohne Sitzung, so streng wie die Registrierung.
        '/delete-banned-user': { window: MINUTE, max: 5 },
      },
    },
    hooks: {
      // Vor der Route, nicht erst beim Speichern: Bei bekannter Adresse legt die
      // Registrierung nichts an und antwortete sonst anders als bei neuer.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email' && ctx.path !== '/update-user') return;
        const body = ctx.body as { name?: unknown } | undefined;
        // Über die API lässt sich nur der Name ändern, nicht etwa image.
        if (ctx.path === '/update-user' && Object.keys(body ?? {}).some((key) => key !== 'name')) {
          throw new APIError('BAD_REQUEST', {
            message: 'Nur der Name lässt sich ändern.',
            code: 'FIELD_NOT_ALLOWED',
          });
        }
        if (body?.name === undefined) return;
        const name = userNameSchema.safeParse(body.name);
        if (!name.success) {
          const message = name.error.issues[0]?.message ?? NAME_MESSAGE;
          throw new APIError('BAD_REQUEST', {
            message,
            code: 'INVALID_NAME',
            fields: [{ field: 'name', message }],
          });
        }
        return { context: { body: { ...body, name: name.data } } };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Adressen gelöschter gesperrter Konten (#295). Better Auth macht aus
          // FORBIDDEN dieselbe Antwort wie bei einer schon vergebenen Adresse.
          before: async (u) => {
            // In der Transaktion der Registrierung: Eine zweite Verbindung aus dem
            // Pool würde bei gleichzeitigen Registrierungen alle blockieren.
            const connection = tracked.transaction() ?? db;
            if (await isBlockedEmail(connection, config.BETTER_AUTH_SECRET, u.email)) {
              throw new APIError('FORBIDDEN');
            }
          },
          after: (u) => audit('registrierung', u.id),
        },
        delete: {
          // Läuft in der Löschtransaktion, bevor Better Auth die erste Zeile
          // anfasst: erst die Sperren, dann die Zeilen (ADR 0019).
          before: async (u) => {
            const tx = tracked.transaction();
            if (tx === undefined) throw new Error('Kontolöschung ohne Transaktion');
            await tx.execute(sql`select app.lock_for_account_deletion(${u.id}::uuid)`);
            await keepIfBanned(tx, config.BETTER_AUTH_SECRET, u);
          },
        },
      },
      session: {
        create: {
          // Gesperrte Konten (#96) bekommen keine Sitzung. Laufende beendet die Sperre selbst.
          before: async (s) => {
            if (await isBanned(s.userId)) {
              throw APIError.from('FORBIDDEN', {
                message: 'Dieses Konto ist gesperrt.',
                code: 'BANNED_USER',
              });
            }
          },
          after: (s) => audit('anmeldung', s.userId, s.ipAddress),
        },
      },
    },
    plugins: [
      twoFactorPlugin({ issuer: 'Goldstein Training' }),
      bannedDeletion({ isBanned, before: beforeDeletion, after: afterDeletion }),
      // iOS und Android: Sitzungs-Token im Keychain/Keystore statt Cookie (ADR 0006).
      // Nur signierte Tokens, so wie sie die Anmeldung in set-auth-token liefert.
      bearer({ requireSignature: true }),
      ...(config.PASSWORD_BREACH_CHECK ? [haveIBeenPwned()] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
