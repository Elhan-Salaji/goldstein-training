/**
 * Daten der Startseite: welche Routine heute dran ist, welche Tage der Woche
 * trainiert wurden und der neueste Rekord.
 */
import type { RoutineSummary, WorkoutDetail, WorkoutSummary } from '@gt/contracts';
import { berlinDay } from '../lib/format.ts';

export interface TodayRoutine {
  routine: RoutineSummary;
  /** Kalendertag des letzten Workouts aus dieser Routine, null = noch nie. */
  lastDay: string | null;
}

/**
 * Die Routine, die am längsten nicht dran war. Noch nie trainierte Routinen
 * kommen zuerst, in der Reihenfolge der Liste. So wechseln sich die Routinen
 * eines Plans von selbst ab.
 */
export function pickTodayRoutine(
  routines: readonly RoutineSummary[],
  workouts: readonly WorkoutSummary[],
): TodayRoutine | null {
  if (routines.length === 0) return null;
  const lastDone = new Map<string, string>();
  for (const workout of workouts) {
    if (workout.routineId === null || lastDone.has(workout.routineId)) continue;
    // Die Liste ist nach Start absteigend sortiert, der erste Treffer ist der neueste.
    lastDone.set(workout.routineId, workout.startedAt);
  }
  let best: RoutineSummary | null = null;
  let bestAt: string | null = null;
  for (const routine of routines) {
    const at = lastDone.get(routine.id) ?? null;
    if (at === null) return { routine, lastDay: null };
    if (bestAt === null || Date.parse(at) < Date.parse(bestAt)) {
      best = routine;
      bestAt = at;
    }
  }
  if (best === null || bestAt === null) return null;
  return { routine: best, lastDay: berlinDay(new Date(bestAt)) };
}

/** Kalendertage mit mindestens einem Workout. */
export const trainedDays = (workouts: readonly WorkoutSummary[]): Set<string> =>
  new Set(workouts.map((workout) => berlinDay(new Date(workout.startedAt))));

export interface LatestRecord {
  day: string;
  exerciseName: string;
  type: WorkoutDetail['records'][number]['type'];
  value: number;
  /** Satz des Rekords, falls vorhanden. */
  set: { weightKg: number | null; reps: number | null } | null;
}

/** Diese Rekordarten sind für Menschen am greifbarsten, in dieser Reihenfolge. */
const RECORD_PRIORITY = [
  'heaviest_weight',
  'best_e1rm',
  'most_reps',
  'best_set_volume',
  'best_workout_volume',
] as const;

/** Wichtigster Rekord eines Workouts für den Hinweis auf der Startseite. */
export function headlineRecord(workout: WorkoutDetail): LatestRecord | null {
  const ordered = [...workout.records].sort(
    (a, b) => RECORD_PRIORITY.indexOf(a.type) - RECORD_PRIORITY.indexOf(b.type),
  );
  const record = ordered[0];
  if (record === undefined) return null;
  const exercise = workout.exercises.find((entry) => entry.exerciseId === record.exerciseId);
  const set = exercise?.sets.find((entry) => entry.id === record.setId);
  return {
    day: berlinDay(new Date(workout.startedAt)),
    exerciseName: exercise?.name ?? '',
    type: record.type,
    value: record.value,
    set:
      set === undefined
        ? null
        : { weightKg: set.metrics['weight_kg'] ?? null, reps: set.metrics['reps'] ?? null },
  };
}

/**
 * Eine Serie ohne ein einziges Workout kann nicht stimmen: Dann fehlt noch ein
 * Teil der Daten, und der Start behauptet nichts.
 */
export const incomplete = (streakWeeks: number, workouts: number): boolean =>
  streakWeeks > 0 && workouts === 0;
