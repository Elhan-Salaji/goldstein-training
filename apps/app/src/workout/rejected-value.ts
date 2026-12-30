/**
 * Die API lehnt einen Wert mit dem Pfad ab, z. B.
 * exercises.0.sets.1.metrics.weight_kg. Daraus wird, was man auf dem Bildschirm
 * wiederfindet: „Bankdrücken, Satz 2, Gewicht: Erlaubt sind 0 bis 1000.“
 */
import type { ApiError } from '../lib/errors.ts';
import type { Draft } from './draft.ts';

const FIELDS: Record<string, string> = {
  weight_kg: 'Gewicht',
  assist_kg: 'Unterstützung',
  reps: 'Wiederholungen',
  duration_s: 'Zeit',
  distance_m: 'Strecke',
  rpe: 'RPE',
};

export function rejectedValue(draft: Draft | null, error: ApiError): string {
  const [first] = error.fields;
  if (first === undefined) return error.message;
  const path = /^exercises\.(\d+)\.sets\.(\d+)\.metrics\.(\w+)$/.exec(first.field);
  const exercise = draft?.exercises[Number(path?.[1])];
  if (path === null || exercise === undefined) return first.message;
  const key = path[3] ?? '';
  const where = [exercise.name, `Satz ${String(Number(path[2]) + 1)}`, FIELDS[key] ?? key];
  return `${where.join(', ')}: ${first.message}`;
}
