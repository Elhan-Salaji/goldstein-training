/**
 * Mail an den Betreiber zu neuen Meldungen. Ohne gemeldeten Text und ohne
 * Angaben zur meldenden Person. Höchstens eine Mail je Zeitfenster: Die erste
 * Meldung geht sofort raus, weitere werden bis zum Ende des Fensters gesammelt.
 * So belegt auch eine Flut höchstens einen Platz in der Mail-Warteschlange.
 */
import type { ReportInput } from '@gt/contracts';
import { smtpErrorFields } from '../log.ts';
import type { Mailer, MailMessage } from '../mail.ts';
import type { Outbox } from '../outbox.ts';

export const REPORT_MAIL_INTERVAL_MS = 60 * 60_000;
/** So viele Meldungen nennt eine Sammelmail einzeln, der Rest wird gezählt. */
export const REPORT_MAIL_LINES = 20;

/**
 * Die Gründe, die die App anbietet (apps/app/src/community/format.ts). Anderes
 * ist freier Text der meldenden Person und steht deshalb nicht in der Mail.
 */
const KNOWN_REASONS = ['Spam oder Werbung', 'Beleidigend', 'Unangemessen', 'Sonstiges'];

const TARGET: Record<ReportInput['targetType'], string> = {
  workout: 'Workout',
  comment: 'Kommentar',
  user: 'Profil',
};

export interface ReportNotice {
  targetType: ReportInput['targetType'];
  reason: string;
  createdAt: Date;
}

export interface ReportNotifierOptions {
  mailer: Mailer;
  outbox: Outbox;
  to: string;
  /** Moderation in der App. */
  moderationUrl: string;
  onError: (fields: object) => void;
  intervalMs?: number;
}

export interface ReportNotifier {
  notify(notice: ReportNotice): Promise<void>;
  /** Beim Herunterfahren: Gesammeltes sofort verschicken. */
  close(): Promise<void>;
}

const time = (date: Date) =>
  date.toLocaleString('de-DE', {
    timeZone: 'Europe/Berlin',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function line({ targetType, reason, createdAt }: ReportNotice): string {
  const shown = KNOWN_REASONS.includes(reason) ? reason : 'eigener Text, siehe Moderation';
  return `- ${time(createdAt)} · Art: ${TARGET[targetType]} · Grund: ${shown}`;
}

export function reportMail(
  to: string,
  moderationUrl: string,
  notices: readonly ReportNotice[],
  omitted = 0,
): MailMessage {
  const total = notices.length + omitted;
  return {
    to,
    subject: total === 1 ? 'Neue Meldung in der Community' : `${String(total)} neue Meldungen`,
    text: [
      'In der Community von Goldstein Training wurde etwas gemeldet.',
      '',
      ...notices.map(line),
      ...(omitted === 0 ? [] : [`- und ${String(omitted)} weitere`]),
      '',
      `Moderation in der App: ${moderationUrl}`,
      'Bitte innerhalb von 24 Stunden bearbeiten.',
    ].join('\n'),
  };
}

export function createReportNotifier({
  mailer,
  outbox,
  to,
  moderationUrl,
  onError,
  intervalMs = REPORT_MAIL_INTERVAL_MS,
}: ReportNotifierOptions): ReportNotifier {
  let pending: ReportNotice[] = [];
  let omitted = 0;
  /** Läuft, solange das Fenster nach der letzten Mail offen ist. */
  let timer: NodeJS.Timeout | undefined;

  const collect = (notices: readonly ReportNotice[], extra = 0) => {
    const all = [...pending, ...notices];
    pending = all.slice(0, REPORT_MAIL_LINES);
    omitted += extra + all.length - pending.length;
  };

  const send = async (): Promise<void> => {
    if (pending.length === 0) return;
    const batch = pending;
    const extra = omitted;
    pending = [];
    omitted = 0;
    // Zurücklegen, der nächste Versuch kommt mit dem Ende des Fensters.
    const retry = (fields: object) => {
      collect(batch, extra);
      onError(fields);
      schedule();
    };
    const accepted = await outbox.run(() =>
      mailer.send(reportMail(to, moderationUrl, batch, extra)).catch((error: unknown) => {
        retry(smtpErrorFields(error));
      }),
    );
    if (!accepted) retry({ code: 'QUEUE_FULL' });
  };

  function schedule(): void {
    timer ??= setTimeout(() => {
      timer = undefined;
      if (pending.length === 0) return;
      schedule();
      void send();
    }, intervalMs).unref();
  }

  return {
    async notify(notice) {
      collect([notice]);
      if (timer !== undefined) return;
      schedule();
      await send();
    },
    async close() {
      await send();
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
