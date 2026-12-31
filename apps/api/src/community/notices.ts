/**
 * Mails nach einer Moderationsentscheidung (#115, Digital Services Act):
 * - an die betroffene Person die Begründung mit Hinweis auf Widerspruch (Art. 17)
 * - an die meldende Person das Ergebnis (Art. 16 Abs. 5)
 * Die Texte nennen keine Daten der jeweils anderen Person.
 */
import { greeting, type MailMessage } from '../mail.ts';

export interface Contact {
  name: string;
  email: string;
}

export interface DecisionFacts {
  decision: 'dismiss' | 'hide' | 'ban';
  /** Begründung des Admins, leer beim Abweisen. */
  reason: string;
  targetType: 'workout' | 'comment' | 'user';
  reportedAt: Date;
  /** Ohne Meldung einer anderen Person (von Amts wegen). */
  ownInitiative: boolean;
  reporter: Contact | null;
  /** Wer von der Entscheidung betroffen ist (nur bei hide und ban). */
  affected: Contact | null;
  /** Text des ausgeblendeten Kommentars. */
  commentBody?: string;
  /** Bei einer Sperre der beanstandete Inhalt, soweit für Admins sichtbar. */
  content?: string;
}

const TERMS_URL = 'https://goldsteinpt.de/nutzungsbedingungen/';
const TARGET: Record<DecisionFacts['targetType'], string> = {
  workout: 'ein Workout',
  comment: 'einen Kommentar',
  user: 'ein Profil',
};

const CONTENT: Record<DecisionFacts['targetType'], string> = {
  workout: 'Workout',
  comment: 'Kommentar',
  user: 'Profil',
};

const day = (date: Date) =>
  date.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium' });
/**
 * Länger als jeder Inhalt, den die Feldgrenzen zulassen (Kommentar 2000, Workout
 * mit 50 Übungsnamen gut 6000): Bei einer Sperre steht alles Beanstandete da.
 */
export const MAX_CONTENT_QUOTE = 7000;
/** Schneidet nach Zeichen, nicht mitten in einem Emoji. */
const quote = (text: string, max = 300) => {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join('')} …` : text;
};

// Ein Absatz pro Zeile, den Umbruch übernimmt das Mailprogramm.
const OBJECTION =
  'Entschieden hat ein Mensch, kein Programm. Wenn du nicht einverstanden bist, antworte ' +
  'innerhalb von sechs Monaten auf diese Mail. Wir prüfen den Fall dann erneut. Daneben ' +
  'steht dir der Weg zu den Gerichten offen.';

function toAffected(facts: DecisionFacts, affected: Contact): MailMessage {
  const lines =
    facts.decision === 'hide'
      ? [
          'wir haben einen Kommentar von dir in der App Goldstein Training ausgeblendet. ' +
            'Andere sehen ihn nicht mehr, du schon.',
          '',
          ...(facts.commentBody === undefined
            ? []
            : [`Dein Kommentar: „${quote(facts.commentBody)}“`]),
        ]
      : [
          'wir haben dein Konto in der App Goldstein Training gesperrt. Du kannst dich nicht ' +
            'mehr anmelden, und andere sehen deine Inhalte nicht mehr. Deine Daten bleiben ' +
            'gespeichert. Auf Wunsch löschen wir sie: Antworte dazu einfach auf diese Mail.',
          '',
          `Beanstandeter Inhalt (${CONTENT[facts.targetType]}): ${
            facts.content === undefined
              ? 'nicht mehr abrufbar'
              : `„${quote(facts.content, MAX_CONTENT_QUOTE)}“`
          }`,
        ];
  return {
    to: affected.email,
    subject:
      facts.decision === 'hide' ? 'Dein Kommentar wurde ausgeblendet' : 'Dein Konto wurde gesperrt',
    text: [
      greeting(affected.name),
      '',
      ...lines,
      `Begründung: ${facts.reason}`,
      facts.ownInitiative
        ? 'Anlass: Wir haben den Fall selbst festgestellt (von Amts wegen).'
        : `Anlass: eine Meldung vom ${day(facts.reportedAt)}.`,
      facts.decision === 'hide'
        ? 'Dauer: unbefristet. Der Kommentar bleibt ausgeblendet, solange wir nichts anderes entscheiden.'
        : 'Dauer: unbefristet. Die Sperre gilt, bis wir sie aufheben.',
      `Regeln: Abschnitt 5 der Nutzungsbedingungen, ${TERMS_URL}`,
      '',
      OBJECTION,
      '',
      'Viele Grüße',
      'Goldstein Training',
    ].join('\n'),
  };
}

function toReporter(facts: DecisionFacts, reporter: Contact): MailMessage {
  const result = {
    dismiss:
      'Wir haben weder einen Verstoß gegen die Nutzungsbedingungen noch gegen Gesetze festgestellt und nichts geändert.',
    hide: 'Wir haben den gemeldeten Kommentar ausgeblendet.',
    ban: 'Wir haben das betroffene Konto gesperrt.',
  }[facts.decision];
  return {
    to: reporter.email,
    subject: 'Deine Meldung wurde geprüft',
    text: [
      greeting(reporter.name),
      '',
      `du hast uns am ${day(facts.reportedAt)} ${TARGET[facts.targetType]} gemeldet. Danke dafür.`,
      result,
      '',
      OBJECTION,
      '',
      'Viele Grüße',
      'Goldstein Training',
    ].join('\n'),
  };
}

/** Mails zu einer Entscheidung, Antworten gehen an replyTo (info@goldsteinpt.de). */
export function moderationMails(facts: DecisionFacts, replyTo: string): MailMessage[] {
  const mails: MailMessage[] = [];
  if (facts.decision !== 'dismiss' && facts.affected !== null) {
    mails.push(toAffected(facts, facts.affected));
  }
  if (facts.reporter !== null) mails.push(toReporter(facts, facts.reporter));
  return mails.map((mail) => ({ ...mail, replyTo }));
}
