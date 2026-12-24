/**
 * Mailversand. Lokal geht alles an Mailpit (SMTP_URL=smtp://127.0.0.1:1025),
 * in Tests an einen Speicher. Inhalte nie ins Log, sie enthalten Links mit Tokens.
 */
import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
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

export function createSmtpMailer(
  smtpUrl: string,
  from: string,
  timeouts: Partial<typeof SMTP_TIMEOUTS> = {},
): Mailer {
  const transport = nodemailer.createTransport({ url: smtpUrl, ...SMTP_TIMEOUTS, ...timeouts });
  return {
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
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
