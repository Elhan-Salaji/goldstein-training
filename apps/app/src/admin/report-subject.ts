/** Kurzer Name einer Meldung für Bedienelemente, ohne den gemeldeten Text. */
import type { Report } from '@gt/contracts';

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

/** Ein Grund darf 1000 Zeichen lang sein, vorgelesen wird nur der Anfang. */
const REASON_LENGTH = 60;

export function reportSubject(
  report: Pick<Report, 'targetType' | 'targetUser' | 'reason'>,
): string {
  const reason = report.reason.replace(/\s+/g, ' ').trim();
  const short =
    reason.length > REASON_LENGTH ? `${reason.slice(0, REASON_LENGTH).trimEnd()}…` : reason;
  return `${TARGET_LABELS[report.targetType]} von ${who(report.targetUser)} (Grund: ${short})`;
}
