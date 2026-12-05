/**
 * Aus gespeicherten Einheiten die Antworten bauen, die die Screens von der API
 * kennen (WorkoutDetail, RoutineSummary …). Rekorde, „Letztes Mal“, Kalender
 * und Serie entstehen mit denselben Funktionen aus @gt/domain wie auf dem
 * Server, sodass offline dieselben Zahlen stehen.
 */
import type {
  Calendar,
  ExerciseSummary,
  OverviewStats,
  PreviousSets,
  RoutineDetail,
  RoutineSummary,
  StatRange,
  WorkoutDetail,
  WorkoutSummary,
} from '@gt/contracts';
import { type LoggedSet, recordHistory, totalVolume, weeklyStreak } from '@gt/domain';
import { addDays, berlinDay, weekOf } from '../lib/format.ts';
import type { RoutineDoc, WorkoutDoc } from './store.ts';

export type ExerciseInfo = Pick<ExerciseSummary, 'id' | 'name' | 'exerciseType' | 'thumbnail'>;
export type Lookup = (id: string) => ExerciseInfo | undefined;

const info = (lookup: Lookup, id: string) => ({
  name: lookup(id)?.name ?? 'Übung',
  exerciseType: lookup(id)?.exerciseType ?? ('weight_reps' as const),
  thumbnail: lookup(id)?.thumbnail ?? null,
});

/** Stabile IDs für Übungen und Sätze innerhalb einer Einheit (React-Schlüssel, Rekord-Bezug). */
const exerciseKey = (rootId: string, index: number) => `${rootId}:${String(index)}`;
const setKey = (rootId: string, exercise: number, set: number) =>
  `${rootId}:${String(exercise)}:${String(set)}`;

// --- Routinen -----------------------------------------------------------------

/** Ohne Zeitstempel im Dokument: Sortiert wird nach Name. */
const LOCAL_TIME = new Date(0).toISOString();

export function routineSummary(doc: RoutineDoc, lookup: Lookup): RoutineSummary {
  return {
    id: doc.id,
    name: doc.name,
    folderId: doc.folderId,
    exerciseNames: doc.exercises.slice(0, 4).map((entry) => info(lookup, entry.exerciseId).name),
    exerciseCount: doc.exercises.length,
    assignedByTrainer: doc.assignedByTrainer,
    updatedAt: LOCAL_TIME,
  };
}

export function routineDetail(doc: RoutineDoc, lookup: Lookup): RoutineDetail {
  return {
    id: doc.id,
    name: doc.name,
    notes: doc.notes,
    folderId: doc.folderId,
    assignedByTrainer: doc.assignedByTrainer,
    updatedAt: LOCAL_TIME,
    exercises: doc.exercises.map((entry, index) => ({
      id: exerciseKey(doc.id, index),
      exerciseId: entry.exerciseId,
      ...info(lookup, entry.exerciseId),
      supersetGroup: entry.supersetGroup,
      restSeconds: entry.restSeconds,
      notes: entry.notes,
      sets: entry.sets.map((set, setIndex) => ({
        id: setKey(doc.id, index, setIndex),
        setType: set.setType,
        targetMetrics: set.targetMetrics,
      })),
    })),
  };
}

export const sortRoutines = (docs: RoutineDoc[]): RoutineDoc[] =>
  [...docs].sort((a, b) => a.name.localeCompare(b.name, 'de'));

// --- Workouts -----------------------------------------------------------------

const finished = (docs: readonly WorkoutDoc[]) =>
  docs
    .filter((doc) => doc.endedAt !== null)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || b.id.localeCompare(a.id));

const loggedSets = (doc: WorkoutDoc, exerciseIndex: number): LoggedSet[] =>
  (doc.exercises[exerciseIndex]?.sets ?? []).map((set, setIndex) => ({
    id: setKey(doc.id, exerciseIndex, setIndex),
    setType: set.setType,
    completed: set.completed,
    weightKg: set.metrics['weight_kg'] ?? null,
    reps: set.metrics['reps'] ?? null,
    durationS: set.metrics['duration_s'] ?? null,
    distanceM: set.metrics['distance_m'] ?? null,
  }));

/** Rekorde, die in diesem Workout aufgestellt wurden, aus dem ganzen lokalen Verlauf. */
export function workoutRecords(
  doc: WorkoutDoc,
  all: readonly WorkoutDoc[],
  lookup: Lookup,
): WorkoutDetail['records'] {
  if (doc.endedAt === null) return [];
  const history = finished(all);
  const exerciseIds = [...new Set(doc.exercises.map((entry) => entry.exerciseId))];
  return exerciseIds.flatMap((exerciseId) => {
    const workouts = history.flatMap((workout) => {
      const indexes = workout.exercises
        .map((entry, index) => (entry.exerciseId === exerciseId ? index : -1))
        .filter((index) => index >= 0);
      if (indexes.length === 0) return [];
      return [
        {
          workoutId: workout.id,
          at: new Date(workout.startedAt),
          sets: indexes.flatMap((index) => loggedSets(workout, index)),
        },
      ];
    });
    return recordHistory(info(lookup, exerciseId).exerciseType, workouts)
      .filter((entry) => entry.workoutId === doc.id)
      .map((entry) => ({ exerciseId, type: entry.type, value: entry.value, setId: entry.setId }));
  });
}

/** Sätze einer Übung aus dem letzten abgeschlossenen Workout vor `doc`, wie GET /workouts/:id/previous-sets. */
export function previousSetsOf(
  doc: WorkoutDoc,
  all: readonly WorkoutDoc[],
  exerciseId: string,
): PreviousSets['sets'] {
  const previous = finished(all)
    .filter(
      (workout) =>
        workout.id !== doc.id && Date.parse(workout.startedAt) < Date.parse(doc.startedAt),
    )
    .flatMap((workout) => workout.exercises)
    .find((other) => other.exerciseId === exerciseId);
  return (previous?.sets ?? []).map((set) => ({ setType: set.setType, metrics: set.metrics }));
}

export function workoutDetail(
  doc: WorkoutDoc,
  all: readonly WorkoutDoc[],
  lookup: Lookup,
): WorkoutDetail {
  return {
    id: doc.id,
    name: doc.name,
    notes: doc.notes,
    routineId: doc.routineId,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    exercises: doc.exercises.map((entry, index) => {
      return {
        id: exerciseKey(doc.id, index),
        exerciseId: entry.exerciseId,
        ...info(lookup, entry.exerciseId),
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
        sets: entry.sets.map((set, setIndex) => ({
          id: setKey(doc.id, index, setIndex),
          setType: set.setType,
          metrics: set.metrics,
          completed: set.completed,
        })),
        previousSets: previousSetsOf(doc, all, entry.exerciseId),
      };
    }),
    records: workoutRecords(doc, all, lookup),
  };
}

export function workoutSummary(
  doc: WorkoutDoc,
  all: readonly WorkoutDoc[],
  lookup: Lookup,
): WorkoutSummary {
  const sets = doc.exercises.flatMap((_, index) => loggedSets(doc, index));
  return {
    id: doc.id,
    name: doc.name,
    routineId: doc.routineId,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    exerciseNames: doc.exercises.slice(0, 4).map((entry) => info(lookup, entry.exerciseId).name),
    exerciseCount: doc.exercises.length,
    completedSets: sets.filter((set) => set.completed && set.setType !== 'warmup').length,
    volumeKg: totalVolume(sets),
    recordCount: workoutRecords(doc, all, lookup).length,
  };
}

/** Wie GET /workouts: abgeschlossene, neueste zuerst, vor before. */
export function listWorkouts(
  all: readonly WorkoutDoc[],
  lookup: Lookup,
  { before, limit }: { before?: string | undefined; limit: number },
): WorkoutSummary[] {
  return finished(all)
    .filter((doc) => before === undefined || Date.parse(doc.startedAt) < Date.parse(before))
    .slice(0, limit)
    .map((doc) => workoutSummary(doc, all, lookup));
}

export const activeWorkout = (all: readonly WorkoutDoc[]): WorkoutDoc | undefined =>
  all.find((doc) => doc.endedAt === null);

export function calendarOf(all: readonly WorkoutDoc[], month: string): Calendar {
  const counts = new Map<string, number>();
  for (const doc of finished(all)) {
    const day = berlinDay(new Date(doc.startedAt));
    if (day.startsWith(month)) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return {
    month,
    days: [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, workouts]) => ({ date, workouts })),
  };
}

const RANGE_DAYS: Record<Exclude<StatRange, 'all'>, number> = { '1m': 30, '3m': 91, '1y': 365 };

/** Statistik ohne Netz. Muskeln fehlen, dafür bräuchte es die Muskeldaten jeder Übung. */
export function overviewOffline(
  all: readonly WorkoutDoc[],
  range: StatRange,
  now: Date,
): OverviewStats {
  const today = berlinDay(now);
  const from = range === 'all' ? null : addDays(today, -RANGE_DAYS[range]);
  const done = finished(all);
  const inRange = done.filter((doc) => from === null || berlinDay(new Date(doc.startedAt)) >= from);
  const weeks = new Map<string, { workouts: number; volumeKg: number }>();
  let sets = 0;
  let volume = 0;
  let seconds = 0;
  for (const doc of inRange) {
    const logged = doc.exercises.flatMap((_, index) => loggedSets(doc, index));
    const workoutVolume = totalVolume(logged);
    sets += logged.filter((set) => set.completed && set.setType !== 'warmup').length;
    volume += workoutVolume;
    if (doc.endedAt !== null) {
      seconds += Math.max(0, (Date.parse(doc.endedAt) - Date.parse(doc.startedAt)) / 1000);
    }
    const monday = weekOf(berlinDay(new Date(doc.startedAt)))[0] ?? today;
    const week = weeks.get(monday) ?? { workouts: 0, volumeKg: 0 };
    weeks.set(monday, { workouts: week.workouts + 1, volumeKg: week.volumeKg + workoutVolume });
  }
  return {
    range,
    workouts: inRange.length,
    completedSets: sets,
    volumeKg: Math.round(volume * 10) / 10,
    durationSeconds: Math.round(seconds),
    streakWeeks: weeklyStreak(
      done.map((doc) => berlinDay(new Date(doc.startedAt))),
      today,
    ),
    weeks: [...weeks.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([weekStart, week]) => ({ weekStart, ...week })),
    muscles: [],
  };
}
