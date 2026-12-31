/** Kurzer Name einer Meldung für Bedienelemente, ohne den gemeldeten Text. */
import type { Report } from '@gt/contracts';
import { berlinDay, formatShortDay } from '../lib/format.ts';

export const TARGET_LABELS: Record<Report['targetType'], string> = {
  comment: 'Kommentar',
  workout: 'Workout',
  user: 'Profil',
};

export const who = (person: Report['reporter']): string =>
  person === null
    ? 'unbekannt'
    : person.username === ''
      ? person.displayName
      : `@${person.username}`;

const clock = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
});

const shorten = (text: string, length: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > length ? `${flat.slice(0, length).trimEnd()}…` : flat;
};

/** Anfang des gemeldeten Inhalts für die Rückfrage. */
export const excerpt = (preview: string): string => shorten(preview, 80);

/** Ein Grund darf 1000 Zeichen lang sein, vorgelesen wird nur der Anfang. */
const REASON_LENGTH = 60;

/** Die Zeit unterscheidet Meldungen mit gleicher Person und gleichem Grund. */
export function reportSubject(
  report: Pick<Report, 'targetType' | 'targetUser' | 'reason' | 'createdAt'>,
): string {
  const at = new Date(report.createdAt);
  const when = `${formatShortDay(berlinDay(at))}, ${clock.format(at)} Uhr`;
  return `${TARGET_LABELS[report.targetType]} von ${who(report.targetUser)} (Grund: ${shorten(report.reason, REASON_LENGTH)}, gemeldet ${when})`;
}
