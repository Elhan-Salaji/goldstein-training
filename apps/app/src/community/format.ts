/** Texte für die Community: Initialen, Sichtbarkeit, Rekord der Feed-Karte, Meldegründe. */
import type { FeedItem, Visibility } from '@gt/contracts';
import { formatRecordValue, formatSet, RECORD_LABELS } from '../lib/records.ts';

/** „Lena Krüger“ → „LK“, „anna“ → „AN“. */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length === 0) return '?';
  if (words.length === 1) return (words[0] ?? '').slice(0, 2).toLocaleUpperCase('de');
  return `${words[0]?.[0] ?? ''}${words.at(-1)?.[0] ?? ''}`.toLocaleUpperCase('de');
}

/** Kurz für Zeilen wie „heute, 7:40 · Follower“. */
export const VISIBILITY_SHORT: Record<Visibility, string> = {
  public: 'öffentlich',
  followers: 'Follower',
  // Geschütztes Leerzeichen: Die Metazeile bricht nicht zwischen „nur“ und „ich“.
  private: 'nur\u00a0ich',
};

/** Auswahl im Profil und beim Workout. */
export const VISIBILITY_OPTIONS: readonly { value: Visibility; label: string; hint: string }[] = [
  { value: 'public', label: 'Alle', hint: 'Jede Person mit Konto. Folgen geht ohne Bestätigung.' },
  { value: 'followers', label: 'Nur Follower', hint: 'Du bestätigst jede Anfrage selbst.' },
  {
    value: 'private',
    label: 'Nur ich',
    hint: 'Niemand in der Community, nur du und dein Trainer.',
  },
];

/** „Bankdrücken LH: 82,5 kg × 5“, ohne Satz „Bankdrücken LH: Bestes Workout-Volumen 7.840 kg“. */
export function formatTopRecord(record: NonNullable<FeedItem['topRecord']>): string {
  const set = formatSet(record.weightKg, record.reps);
  const value =
    record.type === 'heaviest_weight' && set !== ''
      ? set
      : `${RECORD_LABELS[record.type]} ${formatRecordValue(record.type, record.value)}`;
  return record.exerciseName === '' ? value : `${record.exerciseName}: ${value}`;
}

/** Übungen der Karte: höchstens drei Namen, Rest als Zahl. */
export function exerciseLine(names: readonly string[], total: number): string {
  const shown = names.filter((name) => name !== '').slice(0, 3);
  const rest = total - shown.length;
  return rest > 0 ? [...shown, `+${String(rest)} weitere`].join(' · ') : shown.join(' · ');
}

export const REPORT_REASONS = ['Spam oder Werbung', 'Beleidigend', 'Unangemessen', 'Sonstiges'];
