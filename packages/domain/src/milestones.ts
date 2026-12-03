/**
 * Meilensteine (ADR 0012). Ein Admin legt sie ohne Code an: Regeltyp, Schwelle
 * und bei Übungsregeln die Übung. Neue Regeltypen brauchen eine Zeile hier.
 */

export interface UserStats {
  workoutCount: number;
  streakWeeks: number;
  totalVolumeKg: number;
  /** Höchste Wiederholungen eines zählenden Satzes, je Übungs-ID. */
  maxRepsByExercise: Readonly<Record<string, number>>;
  /** Schwerstes Gewicht eines zählenden Satzes, je Übungs-ID. */
  maxWeightByExercise: Readonly<Record<string, number>>;
}

export const MILESTONE_METRICS = [
  'workout_count',
  'streak_weeks',
  'total_volume_kg',
  'exercise_max_reps',
  'exercise_max_weight',
] as const;
export type MilestoneMetric = (typeof MILESTONE_METRICS)[number];

export type MilestoneRule =
  | { metric: 'workout_count' | 'streak_weeks' | 'total_volume_kg'; threshold: number }
  | { metric: 'exercise_max_reps' | 'exercise_max_weight'; exerciseId: string; threshold: number };

const EXERCISE_METRICS = new Set<string>(['exercise_max_reps', 'exercise_max_weight']);

/** Prüft eine Regel aus der Datenbank. Unbekanntes oder Kaputtes ergibt null. */
export function parseRule(value: unknown): MilestoneRule | null {
  if (typeof value !== 'object' || value === null) return null;
  const { metric, threshold, exerciseId } = value as Record<string, unknown>;
  if (typeof metric !== 'string' || !(MILESTONE_METRICS as readonly string[]).includes(metric)) {
    return null;
  }
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0) return null;
  if (EXERCISE_METRICS.has(metric)) {
    if (typeof exerciseId !== 'string' || exerciseId === '') return null;
    return { metric: metric as 'exercise_max_reps', exerciseId, threshold };
  }
  return { metric: metric as 'workout_count', threshold };
}

function currentValue(rule: MilestoneRule, stats: UserStats): number {
  switch (rule.metric) {
    case 'workout_count':
      return stats.workoutCount;
    case 'streak_weeks':
      return stats.streakWeeks;
    case 'total_volume_kg':
      return stats.totalVolumeKg;
    case 'exercise_max_reps':
      return stats.maxRepsByExercise[rule.exerciseId] ?? 0;
    case 'exercise_max_weight':
      return stats.maxWeightByExercise[rule.exerciseId] ?? 0;
  }
}

export interface MilestoneProgress {
  achieved: boolean;
  current: number;
  threshold: number;
  /** 0 bis 1, für Fortschrittsbalken. */
  ratio: number;
}

export function evaluate(rule: MilestoneRule, stats: UserStats): MilestoneProgress {
  const current = currentValue(rule, stats);
  return {
    achieved: current >= rule.threshold,
    current,
    threshold: rule.threshold,
    ratio: Math.min(1, current / rule.threshold),
  };
}
