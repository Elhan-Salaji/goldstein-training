/**
 * Laufendes Workout in der App. Eingaben bleiben Text, bis sie gespeichert
 * werden: So lässt sich „82,“ tippen, ohne dass die Zahl springt. Welche
 * Werte ein Satz hat, kommt aus den Stammdaten (/master-data, ADR 0012).
 */
import type { TypeMetric, WorkoutDetail, WorkoutInput } from '@gt/contracts';
import {
  type Bests,
  bestOfWorkout,
  type Candidate,
  type ExerciseType,
  type LoggedSet,
  newRecords,
  type SetType,
  totalVolume,
} from '@gt/domain';

/** Für Eingabefelder ohne Tausenderpunkt: 1000,5 statt 1.000,5. */
const inputNumber = (fractionDigits: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: fractionDigits, useGrouping: false });

export const DEFAULT_REST_SECONDS = 120;

export interface DraftSet {
  /** Stabiler Schlüssel für React, auch für neue Sätze ohne Server-ID. */
  key: string;
  setType: SetType;
  values: Record<string, string>;
  completed: boolean;
}

export interface DraftExercise {
  key: string;
  exerciseId: string;
  name: string;
  exerciseType: ExerciseType;
  thumbnail: string | null;
  supersetGroup: number | null;
  restSeconds: number | null;
  notes: string;
  previousSets: WorkoutDetail['exercises'][number]['previousSets'];
  sets: DraftSet[];
}

export interface Draft {
  name: string;
  notes: string;
  startedAt: string;
  exercises: DraftExercise[];
}

export type MetricsByType = Partial<Record<ExerciseType, TypeMetric[]>>;

let counter = 0;
export const newKey = (): string => {
  counter += 1;
  return `k${String(counter)}`;
};

// --- Werte ---------------------------------------------------------------------

/** Zeit als m:ss oder h:mm:ss, eine reine Zahl gilt als Sekunden. */
function parseDuration(text: string): number | null {
  const parts = text.split(':');
  if (parts.length > 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) return null;
  const numbers = parts.map(Number);
  if (numbers.slice(1).some((part) => part >= 60)) return null;
  return numbers.reduce((total, part) => total * 60 + part, 0);
}

/**
 * Text → Zahl in der Einheit der API. Strecken tippt man in km, die API
 * speichert Meter. Leer → null, ungültig → NaN.
 */
export function parseMetric(metric: TypeMetric, text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (metric.unitDimension === 'time') return parseDuration(trimmed) ?? Number.NaN;
  const normalized = trimmed.replace(',', '.');
  const pattern = metric.valueType === 'integer' ? /^\d{1,7}$/ : /^\d{1,7}(\.\d{1,3})?$/;
  if (!pattern.test(normalized)) return Number.NaN;
  const value = Number(normalized);
  return metric.unitDimension === 'length' ? Math.round(value * 1000 * 10) / 10 : value;
}

/** Zahl der API → Text fürs Eingabefeld. */
export function formatMetric(metric: TypeMetric, value: number): string {
  if (metric.unitDimension === 'time') {
    const minutes = Math.floor(value / 60);
    const seconds = Math.round(value % 60);
    return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
  }
  if (metric.unitDimension === 'length') return inputNumber(3).format(value / 1000);
  return inputNumber(2).format(value);
}

/** Spaltenüberschrift. */
export function metricLabel(metric: TypeMetric): string {
  switch (metric.unitDimension) {
    case 'mass':
      return metric.key === 'assist_kg' ? '− kg' : 'kg';
    case 'count':
      return 'Wdh';
    case 'time':
      return 'Zeit';
    case 'length':
      return 'km';
    case 'scale':
      return 'RPE';
    default:
      return metric.key;
  }
}

/** Satz aus dem letzten Mal als kurzer Text, z. B. „80 × 5“. */
export function formatPrevious(
  metrics: readonly TypeMetric[],
  values: Readonly<Record<string, number>>,
): string {
  const shown = metrics
    .filter((metric) => metric.required && values[metric.key] !== undefined)
    .map((metric) => formatMetric(metric, values[metric.key] ?? 0));
  return shown.join(' × ');
}

/** Vorherige Sätze bei allen Einträgen dieser Übung setzen, die noch keine haben (#141). */
export function withPreviousSets(
  draft: Draft,
  exerciseId: string,
  sets: DraftExercise['previousSets'],
): Draft {
  if (sets.length === 0) return draft;
  if (
    !draft.exercises.some(
      (entry) => entry.exerciseId === exerciseId && entry.previousSets.length === 0,
    )
  ) {
    return draft;
  }
  return {
    ...draft,
    exercises: draft.exercises.map((entry) =>
      entry.exerciseId === exerciseId && entry.previousSets.length === 0
        ? { ...entry, previousSets: sets }
        : entry,
    ),
  };
}

/**
 * Leere Pflichtfelder mit den Werten vom letzten Mal füllen, also mit dem, was
 * grau im Feld steht (#141). Ausgefüllte Felder bleiben, wie sie sind.
 */
export function fillFromPrevious(
  set: DraftSet,
  previous: DraftExercise['previousSets'][number] | undefined,
  metrics: readonly TypeMetric[],
): DraftSet {
  if (previous === undefined) return set;
  const values = { ...set.values };
  let filled = false;
  for (const metric of metrics) {
    const value = previous.metrics[metric.key];
    if (!metric.required || value === undefined || (values[metric.key] ?? '').trim() !== '') {
      continue;
    }
    values[metric.key] = formatMetric(metric, value);
    filled = true;
  }
  return filled ? { ...set, values } : set;
}

/** Warum sich der Satz nicht abhaken lässt, oder null. */
export function setProblem(metrics: readonly TypeMetric[], set: DraftSet): string | null {
  for (const metric of metrics) {
    const value = parseMetric(metric, set.values[metric.key] ?? '');
    if (value === null) {
      if (metric.required) return `Bitte ${metricLabel(metric)} eintragen.`;
      continue;
    }
    if (Number.isNaN(value)) return `${metricLabel(metric)}: bitte eine Zahl eingeben.`;
    if (value < metric.min || value > metric.max) {
      return `${metricLabel(metric)}: zwischen ${formatMetric(metric, metric.min)} und ${formatMetric(metric, metric.max)}.`;
    }
  }
  return null;
}

/** Gültige Zahlen eines Satzes. Leere und ungültige Felder fehlen. */
export function setMetrics(metrics: readonly TypeMetric[], set: DraftSet): Record<string, number> {
  const result: Record<string, number> = {};
  for (const metric of metrics) {
    const value = parseMetric(metric, set.values[metric.key] ?? '');
    if (value !== null && !Number.isNaN(value)) result[metric.key] = value;
  }
  return result;
}

// --- Umwandlung ----------------------------------------------------------------

export function fromDetail(detail: WorkoutDetail, byType: MetricsByType): Draft {
  return {
    name: detail.name,
    notes: detail.notes,
    startedAt: detail.startedAt,
    exercises: detail.exercises.map((exercise) => {
      const metrics = byType[exercise.exerciseType] ?? [];
      return {
        key: exercise.id,
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        exerciseType: exercise.exerciseType,
        thumbnail: exercise.thumbnail,
        supersetGroup: exercise.supersetGroup,
        restSeconds: exercise.restSeconds,
        notes: exercise.notes,
        previousSets: exercise.previousSets,
        sets: exercise.sets.map((set) => ({
          key: set.id,
          setType: set.setType,
          completed: set.completed,
          values: Object.fromEntries(
            metrics
              .filter((metric) => set.metrics[metric.key] !== undefined)
              .map((metric) => [metric.key, formatMetric(metric, set.metrics[metric.key] ?? 0)]),
          ),
        })),
      };
    }),
  };
}

/**
 * Für PUT /workouts/:id. Ein abgehakter Satz mit fehlerhaften Werten würde die
 * API ablehnen, deshalb geht er als offen raus (abhaken prüft vorher).
 */
export function toInput(draft: Draft, byType: MetricsByType): WorkoutInput {
  return {
    name: draft.name,
    notes: draft.notes,
    startedAt: draft.startedAt,
    endedAt: null,
    exercises: draft.exercises.map((exercise) => {
      const metrics = byType[exercise.exerciseType] ?? [];
      return {
        exerciseId: exercise.exerciseId,
        supersetGroup: exercise.supersetGroup,
        restSeconds: exercise.restSeconds,
        notes: exercise.notes,
        sets: exercise.sets.map((set) => ({
          setType: set.setType,
          metrics: setMetrics(metrics, set),
          completed: set.completed && setProblem(metrics, set) === null,
        })),
      };
    }),
  };
}

// --- Fortschritt ---------------------------------------------------------------

export interface Position {
  exercise: number;
  set: number;
}

/** Erster offener Satz, in Übungsreihenfolge. null = alles abgehakt. */
export function currentPosition(draft: Draft): Position | null {
  for (const [exerciseIndex, exercise] of draft.exercises.entries()) {
    const setIndex = exercise.sets.findIndex((set) => !set.completed);
    if (setIndex !== -1) return { exercise: exerciseIndex, set: setIndex };
  }
  return null;
}

/** Noch nicht abgehakte Sätze, für die Rückfrage vor dem Beenden. */
export const openSets = (draft: Draft): number =>
  draft.exercises.reduce(
    (total, exercise) => total + exercise.sets.filter((set) => !set.completed).length,
    0,
  );

/** Ginge beim Entfernen der Übung etwas Eingetragenes oder Abgehaktes verloren? */
export const hasEntries = (exercise: DraftExercise): boolean =>
  exercise.sets.some(
    (set) => set.completed || Object.values(set.values).some((value) => value.trim() !== ''),
  );

/** Übungen, deren Sätze alle abgehakt sind. */
export const finishedExercises = (draft: Draft): number =>
  draft.exercises.filter(
    (exercise) => exercise.sets.length > 0 && exercise.sets.every((set) => set.completed),
  ).length;

/** Nummer des Satzes für die Anzeige: Aufwärmsätze heißen „A“ und zählen nicht mit. */
export function setLabel(sets: readonly DraftSet[], index: number): string {
  const set = sets[index];
  if (set === undefined) return '';
  if (set.setType === 'warmup') return 'A';
  if (set.setType === 'drop') return 'D';
  if (set.setType === 'failure') return 'V';
  const number = sets.slice(0, index + 1).filter((entry) => entry.setType === 'normal').length;
  return String(number);
}

const toLogged = (metrics: readonly TypeMetric[], set: DraftSet): LoggedSet => {
  const values = setMetrics(metrics, set);
  return {
    id: set.key,
    setType: set.setType,
    completed: set.completed,
    weightKg: values['weight_kg'] ?? null,
    reps: values['reps'] ?? null,
    durationS: values['duration_s'] ?? null,
    distanceM: values['distance_m'] ?? null,
  };
};

/** Gewicht × Wiederholungen aller zählenden Sätze. */
export const liveVolume = (draft: Draft, byType: MetricsByType): number =>
  totalVolume(
    draft.exercises.flatMap((exercise) =>
      exercise.sets.map((set) => toLogged(byType[exercise.exerciseType] ?? [], set)),
    ),
  );

/**
 * Welche Rekorde dieser Satz aufstellen würde, wenn er abgehakt wird.
 * bests: bisherige Bestwerte der Übung (vor diesem Workout), plus die schon
 * abgehakten Sätze dieses Workouts.
 */
export function recordPreview(
  exercise: DraftExercise,
  setIndex: number,
  metrics: readonly TypeMetric[],
  bests: Bests,
): Candidate[] {
  const set = exercise.sets[setIndex];
  if (set === undefined || set.setType === 'warmup') return [];
  const earlier = exercise.sets
    .filter((entry, index) => index !== setIndex && entry.completed)
    .map((entry) => toLogged(metrics, entry));
  const before = { ...bests };
  for (const candidate of bestOfWorkout(exercise.exerciseType, earlier)) {
    if (candidate.type === 'best_workout_volume') continue;
    before[candidate.type] = Math.max(before[candidate.type] ?? 0, candidate.value);
  }
  const single = bestOfWorkout(exercise.exerciseType, [
    { ...toLogged(metrics, set), completed: true },
  ]).filter((candidate) => candidate.type !== 'best_workout_volume');
  return newRecords(before, single);
}

// --- Änderungen ----------------------------------------------------------------

/** Neuer Satz übernimmt die Werte des letzten (wie in Hevy), offen. */
export function addSet(exercise: DraftExercise): DraftExercise {
  const last = exercise.sets.at(-1);
  return {
    ...exercise,
    sets: [
      ...exercise.sets,
      {
        key: newKey(),
        setType: last?.setType === 'warmup' ? 'normal' : (last?.setType ?? 'normal'),
        values: { ...(last?.values ?? {}) },
        completed: false,
      },
    ],
  };
}

export function updateExercise(
  draft: Draft,
  index: number,
  change: (exercise: DraftExercise) => DraftExercise,
): Draft {
  return {
    ...draft,
    exercises: draft.exercises.map((exercise, position) =>
      position === index ? change(exercise) : exercise,
    ),
  };
}

export function updateSet(
  draft: Draft,
  position: Position,
  change: (set: DraftSet) => DraftSet,
): Draft {
  return updateExercise(draft, position.exercise, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set, index) => (index === position.set ? change(set) : set)),
  }));
}

export function removeSet(draft: Draft, position: Position): Draft {
  return updateExercise(draft, position.exercise, (exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((_, index) => index !== position.set),
  }));
}

/** Gegenstück zu `removeSet`: Satz wieder an seine Stelle setzen. */
export function insertSet(draft: Draft, position: Position, set: DraftSet): Draft {
  return updateExercise(draft, position.exercise, (exercise) => ({
    ...exercise,
    sets: [...exercise.sets.slice(0, position.set), set, ...exercise.sets.slice(position.set)],
  }));
}

export function removeExercise(draft: Draft, index: number): Draft {
  return { ...draft, exercises: draft.exercises.filter((_, position) => position !== index) };
}

/** Übung hinten anfügen, mit einem leeren Satz (oder den Werten vom letzten Mal). */
export function appendExercise(
  draft: Draft,
  exercise: Pick<DraftExercise, 'exerciseId' | 'name' | 'exerciseType' | 'thumbnail'>,
): Draft {
  return {
    ...draft,
    exercises: [
      ...draft.exercises,
      {
        ...exercise,
        key: newKey(),
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        previousSets: [],
        sets: [{ key: newKey(), setType: 'normal', values: {}, completed: false }],
      },
    ],
  };
}

/** Kürzel aus `setLabel` ausgeschrieben: für Screenreader und die Legende. */
export const SET_LETTERS: Record<string, { name: string; legend: string }> = {
  A: { name: 'Aufwärmsatz', legend: 'A = Aufwärmen' },
  D: { name: 'Dropsatz', legend: 'D = Drop' },
  V: { name: 'Satz bis zum Versagen', legend: 'V = Versagen' },
};

/** Nur die Kürzel, die in dieser Übung vorkommen. */
export function setLegend(sets: readonly DraftSet[]): string {
  const used = new Set(sets.map((_, index) => setLabel(sets, index)));
  return Object.entries(SET_LETTERS)
    .filter(([letter]) => used.has(letter))
    .map(([, entry]) => entry.legend)
    .join(' · ');
}
