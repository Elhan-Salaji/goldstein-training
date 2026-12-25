/**
 * Mailversand. Lokal geht alles an Mailpit (SMTP_URL=smtp://127.0.0.1:1025),
 * in Tests an einen Speicher. Inhalte nie ins Log, sie enthalten Links mit Tokens.
 */
import { userNameSchema } from '@gt/contracts';
import nodemailer from 'nodemailer';
import { type Config, requiresStartTls } from './config.ts';
import { smtpErrorFields } from './log.ts';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

/** Anrede. Ein Altname, der die Regeln nicht erfüllt, kommt in keine Mail. */
export function greeting(name: string): string {
  const parsed = userNameSchema.safeParse(name);
  return parsed.success ? `Hallo ${parsed.data},` : 'Hallo,';
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Die Vorgaben von nodemailer (2 Minuten Verbindung, 10 Minuten Stille) ließen
 * eine hängende Verbindung die Anfrage offen halten, während der Besucher wartet.
 * Ein erreichbarer Mailserver verbindet und grüßt in unter einer Sekunde, 10 s
 * lassen reichlich Luft. connectionTimeout umfasst DNS, Verbindung und
 * Begrüßung. Nach den Daten prüft ein Server die Mail teils einige Sekunden,
 * deshalb 20 s Stille auf dem Socket.
 */
export const SMTP_TIMEOUTS = {
  dnsTimeout: 10_000,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
};

/**
 * Frist für den ganzen Versand. Die Zeitlimits oben messen nur Phasen und Stille,
 * ein Server, der tröpfchenweise antwortet, liefe sonst beliebig lange. 45 s
 * liegen über Verbindung plus einer vollen Stille nach den Daten.
 */
export const SMTP_DEADLINE_MS = 45_000;

/** Fehler, die nodemailer nur vor der Übergabe der Mail meldet. */
const BEFORE_HANDOVER = ['EDNS', 'EAUTH', 'EENVELOPE', 'ETLS', 'EREQUIRETLS'];
const SETUP_TIMEOUTS = ['CONNECT_TIMEOUT', 'GREETING_TIMEOUT', 'UPGRADE_TIMEOUT'];

/**
 * Abbrüche und Stille nach dem Verbindungsaufbau bleiben unklar: Der Server kann
 * die Mail schon haben.
 */
function surelyNotSent(error: unknown): boolean {
  const { code, responseCode, syscall, timeoutType } = error as {
    code?: unknown;
    responseCode?: unknown;
    syscall?: unknown;
    timeoutType?: unknown;
  };
  return (
    (typeof responseCode === 'number' && responseCode >= 400) ||
    BEFORE_HANDOVER.includes(code as string) ||
    syscall === 'connect' ||
    SETUP_TIMEOUTS.includes(timeoutType as string)
  );
}

/**
 * Ersetzt den Fehler von nodemailer. Dessen Meldung und Felder enthalten
 * Adressen und die Antwort des Servers, so gelangen sie in kein Log.
 */
export class MailError extends Error {
  readonly code: unknown;
  readonly command: unknown;
  readonly responseCode: unknown;
  /** true nur, wenn der Server die Mail sicher nicht angenommen hat. */
  readonly notSent: boolean;

  constructor(cause: unknown) {
    super('Mailversand fehlgeschlagen');
    const fields = smtpErrorFields(cause);
    this.code = fields.code;
    this.command = fields.command;
    this.responseCode = fields.responseCode;
    this.notSent = surelyNotSent(cause);
  }
}

export interface SmtpOptions {
  /** Ohne STARTTLS nicht senden (nur für smtp://, smtps:// ist ohnehin TLS). */
  requireTLS?: boolean;
  timeouts?: Partial<typeof SMTP_TIMEOUTS>;
  deadlineMs?: number;
}

export function createSmtpMailer(
  smtpUrl: string,
  from: string,
  { requireTLS = false, timeouts = {}, deadlineMs = SMTP_DEADLINE_MS }: SmtpOptions = {},
): Mailer {
  const transport = (() => {
    try {
      return nodemailer.createTransport({
        url: smtpUrl,
        requireTLS,
        ...SMTP_TIMEOUTS,
        ...timeouts,
      });
    } catch {
      // Ohne cause: nodemailer hängt die URL samt Passwort an den Fehler (input).
      throw new Error('Ungültige Konfiguration: SMTP_URL');
    }
  })();
  return {
    async send(message) {
      // Mit signal schließt nodemailer bei Ablauf auch die Verbindung.
      const mail = { from, ...message, signal: AbortSignal.timeout(deadlineMs) };
      try {
        await transport.sendMail(mail);
      } catch (error) {
        throw new MailError(error);
      }
    },
  };
}

/** Der Mailer der laufenden API mit den Regeln aus der Konfiguration. */
export function createMailer(config: Pick<Config, 'NODE_ENV' | 'SMTP_URL' | 'MAIL_FROM'>): Mailer {
  return createSmtpMailer(config.SMTP_URL, config.MAIL_FROM, {
    requireTLS: requiresStartTls(config),
  });
}

/** Für Tests: merkt sich alle Mails. */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  lastTo(to: string): MailMessage | undefined {
    return this.sent.findLast((message) => message.to === to);
  }
}
