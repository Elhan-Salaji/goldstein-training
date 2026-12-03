/**
 * Sätze, 1RM und Volumen. Gewichte immer in kg, Umrechnung nur für die Anzeige
 * (units.ts).
 */

export const SET_TYPES = ['warmup', 'normal', 'drop', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];

export interface LoggedSet {
  id: string;
  setType: SetType;
  completed: boolean;
  weightKg?: number | null | undefined;
  reps?: number | null | undefined;
  durationS?: number | null | undefined;
  distanceM?: number | null | undefined;
}

/** Aufwärmsätze und nicht abgehakte Sätze zählen weder für Volumen noch für Rekorde. */
export function counts(set: LoggedSet): boolean {
  return set.completed && set.setType !== 'warmup';
}

const positive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Über 12 Wiederholungen sagen die Formeln wenig aus, dann gibt es kein 1RM. */
export const MAX_REPS_FOR_1RM = 12;

export type OneRepMaxFormula = 'epley' | 'brzycki';

/** Geschätztes Maximalgewicht für eine Wiederholung, auf 0,1 kg gerundet. */
export function estimateOneRepMax(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
  formula: OneRepMaxFormula = 'epley',
): number | null {
  if (!positive(weightKg) || !positive(reps) || !Number.isInteger(reps)) return null;
  if (reps > MAX_REPS_FOR_1RM) return null;
  if (reps === 1) return round(weightKg);
  const estimate = formula === 'epley' ? weightKg * (1 + reps / 30) : (weightKg * 36) / (37 - reps);
  return round(estimate);
}

/** Gewicht × Wiederholungen eines zählenden Satzes, sonst 0. */
export function setVolume(set: LoggedSet): number {
  if (!counts(set) || !positive(set.weightKg) || !positive(set.reps)) return 0;
  return round(set.weightKg * set.reps);
}

export function totalVolume(sets: readonly LoggedSet[]): number {
  return round(sets.reduce((sum, set) => sum + setVolume(set), 0));
}

/** Rundet auf 0,1, ohne Fließkomma-Reste wie 82.50000001. */
export function round(value: number): number {
  return Math.round(value * 10) / 10;
}
