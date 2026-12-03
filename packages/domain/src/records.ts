/**
 * Persönliche Rekorde. Ein Rekord braucht einen echt höheren Wert, Gleichstand
 * zählt nicht. Welche Rekordarten es gibt, hängt vom Übungstyp ab.
 */
import { counts, estimateOneRepMax, type LoggedSet, round, setVolume } from './sets.ts';

export const RECORD_TYPES = [
  'heaviest_weight',
  'best_e1rm',
  'most_reps',
  'best_set_volume',
  'best_workout_volume',
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export type ExerciseType =
  | 'weight_reps'
  | 'bodyweight_reps'
  | 'assisted_bodyweight'
  | 'weighted_bodyweight'
  | 'duration'
  | 'distance_duration'
  | 'weight_distance';

/**
 * Bei unterstützten Übungen ist weniger Gewicht besser, ein „schwerstes
 * Gewicht“ wäre dort irreführend. Zeit- und Streckenübungen haben in V1 keine
 * Rekorde (die fünf Arten aus dem Auftrag betreffen Gewicht und Wiederholungen).
 */
export const RECORD_TYPES_BY_EXERCISE_TYPE: Record<ExerciseType, readonly RecordType[]> = {
  weight_reps: RECORD_TYPES,
  weighted_bodyweight: ['heaviest_weight', 'most_reps'],
  bodyweight_reps: ['most_reps'],
  assisted_bodyweight: ['most_reps'],
  weight_distance: ['heaviest_weight'],
  duration: [],
  distance_duration: [],
};

export interface Candidate {
  type: RecordType;
  value: number;
  /** null bei best_workout_volume: Der Wert gehört zum ganzen Workout. */
  setId: string | null;
}

/** Beste Werte einer Übung in einem Workout, je Rekordart einer. */
export function bestOfWorkout(exerciseType: ExerciseType, sets: readonly LoggedSet[]): Candidate[] {
  const allowed = RECORD_TYPES_BY_EXERCISE_TYPE[exerciseType];
  const best = new Map<RecordType, Candidate>();
  const offer = (type: RecordType, value: number | null, setId: string | null) => {
    if (!allowed.includes(type) || value === null || value <= 0) return;
    const current = best.get(type);
    // Bei Gleichstand im selben Workout gilt der frühere Satz.
    if (current === undefined || value > current.value) best.set(type, { type, value, setId });
  };

  let workoutVolume = 0;
  for (const set of sets) {
    if (!counts(set)) continue;
    offer('heaviest_weight', set.weightKg ?? null, set.id);
    offer('best_e1rm', estimateOneRepMax(set.weightKg, set.reps), set.id);
    offer('most_reps', set.reps ?? null, set.id);
    const volume = setVolume(set);
    offer('best_set_volume', volume, set.id);
    workoutVolume += volume;
  }
  offer('best_workout_volume', round(workoutVolume), null);
  return RECORD_TYPES.flatMap((type) => {
    const candidate = best.get(type);
    return candidate === undefined ? [] : [candidate];
  });
}

export type Bests = Partial<Record<RecordType, number>>;

/** Was davon ist neu gegenüber den bisherigen Bestwerten? Für den Hinweis beim Loggen. */
export function newRecords(previous: Bests, candidates: readonly Candidate[]): Candidate[] {
  return candidates.filter((candidate) => candidate.value > (previous[candidate.type] ?? 0));
}

export interface WorkoutOfExercise {
  workoutId: string;
  /** Zeitpunkt des Workouts, bestimmt die Reihenfolge. */
  at: Date;
  sets: readonly LoggedSet[];
}

export interface RecordEntry extends Candidate {
  workoutId: string;
  achievedAt: Date;
  /** Wann ein späterer Rekord diesen abgelöst hat, null = aktueller Rekord. */
  supersededAt: Date | null;
}

/**
 * Berechnet alle Rekorde einer Übung aus dem ganzen Verlauf neu. So bleiben
 * Rekorde richtig, wenn ein altes Workout geändert oder gelöscht wird: Der
 * Server ersetzt die gespeicherten Rekorde der Übung durch dieses Ergebnis.
 */
export function recordHistory(
  exerciseType: ExerciseType,
  workouts: readonly WorkoutOfExercise[],
): RecordEntry[] {
  const ordered = [...workouts].sort(
    (a, b) => a.at.getTime() - b.at.getTime() || a.workoutId.localeCompare(b.workoutId),
  );
  const entries: RecordEntry[] = [];
  const current = new Map<RecordType, RecordEntry>();
  for (const workout of ordered) {
    for (const candidate of bestOfWorkout(exerciseType, workout.sets)) {
      const previous = current.get(candidate.type);
      if (previous !== undefined && candidate.value <= previous.value) continue;
      if (previous !== undefined) previous.supersededAt = workout.at;
      const entry: RecordEntry = {
        ...candidate,
        workoutId: workout.workoutId,
        achievedAt: workout.at,
        supersededAt: null,
      };
      entries.push(entry);
      current.set(candidate.type, entry);
    }
  }
  return entries;
}

/** Aktuelle Bestwerte aus einer Rekordliste (ohne abgelöste). */
export function currentBests(entries: readonly RecordEntry[]): Bests {
  const bests: Bests = {};
  for (const entry of entries) {
    if (entry.supersededAt === null) bests[entry.type] = entry.value;
  }
  return bests;
}
