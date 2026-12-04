/** Rekordarten auf Deutsch und ihre Werte als Text. */
import type { WorkoutDetail } from '@gt/contracts';
import { formatKg, formatNumber } from './format.ts';

type RecordType = WorkoutDetail['records'][number]['type'];

export const RECORD_LABELS: Record<RecordType, string> = {
  heaviest_weight: 'Schwerstes Gewicht',
  best_e1rm: 'Bestes 1RM (geschätzt)',
  most_reps: 'Meiste Wiederholungen',
  best_set_volume: 'Bestes Satzvolumen',
  best_workout_volume: 'Bestes Workout-Volumen',
};

/** Kurz für die Vorschau beim Loggen. */
export const RECORD_SHORT: Record<RecordType, string> = {
  heaviest_weight: 'Gewicht',
  best_e1rm: '1RM',
  most_reps: 'Wdh.',
  best_set_volume: 'Satzvolumen',
  best_workout_volume: 'Workout-Volumen',
};

export const formatRecordValue = (type: RecordType, value: number): string =>
  type === 'most_reps' ? `${formatNumber(value, 0)} Wdh.` : formatKg(value);

/** „82,5 kg × 5“, „× 12“ oder „82,5 kg“. */
export function formatSet(weightKg: number | null | undefined, reps: number | null | undefined) {
  const weight = weightKg === null || weightKg === undefined ? null : formatKg(weightKg);
  const count = reps === null || reps === undefined ? null : `× ${formatNumber(reps, 0)}`;
  return [weight, count].filter((part) => part !== null).join(' ');
}
