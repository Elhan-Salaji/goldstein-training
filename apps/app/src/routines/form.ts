/**
 * Routine im Editor. Zielwerte bleiben Text wie beim Loggen, Pausen in
 * Sekunden als Text. Supersätze: Übungen mit derselben Gruppennummer.
 */
import type { RoutineDetail, RoutineInput } from '@gt/contracts';
import type { ExerciseType, SetType } from '@gt/domain';
import {
  formatMetric,
  type MetricsByType,
  newKey,
  parseMetric,
  setMetrics,
} from '../workout/draft.ts';

export interface FormSet {
  key: string;
  setType: SetType;
  values: Record<string, string>;
}

export interface FormExercise {
  key: string;
  exerciseId: string;
  name: string;
  exerciseType: ExerciseType;
  thumbnail: string | null;
  supersetGroup: number | null;
  /** Pause in Sekunden als Text, leer = Standard. */
  rest: string;
  notes: string;
  sets: FormSet[];
}

export interface RoutineForm {
  name: string;
  notes: string;
  folderId: string | null;
  exercises: FormExercise[];
}

export const emptyForm = (): RoutineForm => ({
  name: '',
  notes: '',
  folderId: null,
  exercises: [],
});

export function fromRoutine(detail: RoutineDetail, byType: MetricsByType): RoutineForm {
  return {
    name: detail.name,
    notes: detail.notes,
    folderId: detail.folderId,
    exercises: detail.exercises.map((exercise) => {
      const metrics = byType[exercise.exerciseType] ?? [];
      return {
        key: exercise.id,
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        exerciseType: exercise.exerciseType,
        thumbnail: exercise.thumbnail,
        supersetGroup: exercise.supersetGroup,
        rest: exercise.restSeconds === null ? '' : String(exercise.restSeconds),
        notes: exercise.notes,
        sets: exercise.sets.map((set) => ({
          key: set.id,
          setType: set.setType,
          values: Object.fromEntries(
            metrics
              .filter((metric) => set.targetMetrics[metric.key] !== undefined)
              .map((metric) => [
                metric.key,
                formatMetric(metric, set.targetMetrics[metric.key] ?? 0),
              ]),
          ),
        })),
      };
    }),
  };
}

export interface FormProblem {
  field: string;
  message: string;
}

/** Prüft, was die API sonst mit 400 ablehnen würde. Feldnamen wie in der API. */
export function formProblems(form: RoutineForm, byType: MetricsByType): FormProblem[] {
  const problems: FormProblem[] = [];
  if (form.name.trim() === '')
    problems.push({ field: 'name', message: 'Bitte gib einen Namen ein.' });
  form.exercises.forEach((exercise, index) => {
    if (exercise.rest.trim() !== '') {
      const seconds = Number(exercise.rest.trim());
      if (!Number.isInteger(seconds) || seconds < 0 || seconds > 3600) {
        problems.push({
          field: `exercises.${String(index)}.restSeconds`,
          message: 'Pause in Sekunden, 0 bis 3600.',
        });
      }
    }
    const metrics = byType[exercise.exerciseType] ?? [];
    exercise.sets.forEach((set, setIndex) => {
      for (const metric of metrics) {
        const value = parseMetric(metric, set.values[metric.key] ?? '');
        if (value !== null && (Number.isNaN(value) || value < metric.min || value > metric.max)) {
          problems.push({
            field: `exercises.${String(index)}.sets.${String(setIndex)}.targetMetrics.${metric.key}`,
            message: 'Bitte eine gültige Zahl eingeben.',
          });
        }
      }
    });
  });
  return problems;
}

export function toInput(form: RoutineForm, byType: MetricsByType): RoutineInput {
  return {
    name: form.name.trim(),
    notes: form.notes.trim(),
    folderId: form.folderId,
    exercises: form.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      supersetGroup: exercise.supersetGroup,
      restSeconds: exercise.rest.trim() === '' ? null : Number(exercise.rest.trim()),
      notes: exercise.notes.trim(),
      sets: exercise.sets.map((set) => ({
        setType: set.setType,
        targetMetrics: setMetrics(byType[exercise.exerciseType] ?? [], {
          ...set,
          completed: false,
        }),
      })),
    })),
  };
}

// --- Änderungen ----------------------------------------------------------------

export function addExercise(
  form: RoutineForm,
  exercise: Pick<FormExercise, 'exerciseId' | 'name' | 'exerciseType' | 'thumbnail'>,
): RoutineForm {
  const sets = Array.from({ length: 3 }, (): FormSet => ({
    key: newKey(),
    setType: 'normal',
    values: {},
  }));
  return {
    ...form,
    exercises: [
      ...form.exercises,
      { ...exercise, key: newKey(), supersetGroup: null, rest: '', notes: '', sets },
    ],
  };
}

export function updateExercise(
  form: RoutineForm,
  index: number,
  change: (exercise: FormExercise) => FormExercise,
): RoutineForm {
  return {
    ...form,
    exercises: form.exercises.map((exercise, position) =>
      position === index ? change(exercise) : exercise,
    ),
  };
}

/** Übung eine Stelle nach oben (-1) oder unten (+1). */
export function moveExercise(form: RoutineForm, index: number, direction: -1 | 1): RoutineForm {
  const target = index + direction;
  if (target < 0 || target >= form.exercises.length) return form;
  const exercises = [...form.exercises];
  const [moved] = exercises.splice(index, 1);
  if (moved === undefined) return form;
  exercises.splice(target, 0, moved);
  return { ...form, exercises: normalizeSupersets(exercises) };
}

export function removeExercise(form: RoutineForm, index: number): RoutineForm {
  return {
    ...form,
    exercises: normalizeSupersets(form.exercises.filter((_, position) => position !== index)),
  };
}

/**
 * Verbindet die Übung mit der nächsten zu einem Supersatz oder trennt die
 * beiden. Beim Trennen bleibt der Rest der Gruppe hinter der Grenze zusammen.
 */
export function toggleSuperset(form: RoutineForm, index: number): RoutineForm {
  const exercise = form.exercises[index];
  const next = form.exercises[index + 1];
  if (exercise === undefined || next === undefined) return form;
  const groups = form.exercises.map((entry) => entry.supersetGroup);
  const current = exercise.supersetGroup;
  const linked = current !== null && current === next.supersetGroup;
  // Vorläufige Nummern über 20, normalizeSupersets nummeriert danach neu.
  const fresh = Math.max(20, ...groups.map((group) => group ?? 0)) + 1;
  if (linked) {
    for (let i = index + 1; i < groups.length && groups[i] === current; i += 1) groups[i] = fresh;
  } else {
    const target = current ?? next.supersetGroup ?? fresh;
    const old = next.supersetGroup;
    groups[index] = target;
    for (let i = index + 1; i < groups.length; i += 1) {
      if (i > index + 1 && (old === null || groups[i] !== old)) break;
      groups[i] = target;
    }
  }
  return {
    ...form,
    exercises: normalizeSupersets(
      form.exercises.map((entry, position) => ({
        ...entry,
        supersetGroup: groups[position] ?? null,
      })),
    ),
  };
}

/**
 * Supersätze sind zusammenhängende Läufe mit gleicher Nummer. Sie werden
 * 1, 2, 3 … durchnummeriert, einzelne Übungen ohne Partner verlieren die Gruppe.
 */
export function normalizeSupersets(exercises: readonly FormExercise[]): FormExercise[] {
  let number = 0;
  return exercises.map((exercise, index) => {
    const group = exercise.supersetGroup;
    if (group === null) return exercise;
    const withPrevious = exercises[index - 1]?.supersetGroup === group;
    const withNext = exercises[index + 1]?.supersetGroup === group;
    if (!withPrevious && !withNext) return { ...exercise, supersetGroup: null };
    if (!withPrevious) number += 1;
    return { ...exercise, supersetGroup: number };
  });
}

export function addSet(exercise: FormExercise): FormExercise {
  const last = exercise.sets.at(-1);
  return {
    ...exercise,
    sets: [
      ...exercise.sets,
      {
        key: newKey(),
        setType: last?.setType === 'warmup' ? 'normal' : (last?.setType ?? 'normal'),
        values: { ...(last?.values ?? {}) },
      },
    ],
  };
}

const NEXT_TYPE: Record<SetType, SetType> = {
  normal: 'warmup',
  warmup: 'drop',
  drop: 'failure',
  failure: 'normal',
};

/** Tippen auf die Satznummer wechselt die Satzart (wie in Hevy). */
export const cycleSetType = (setType: SetType): SetType => NEXT_TYPE[setType];

/** Gespeicherte Routine als Eingabe für PUT, z. B. um eine Übung anzuhängen. */
export function toRoutineInput(detail: RoutineDetail): RoutineInput {
  return {
    name: detail.name,
    notes: detail.notes,
    folderId: detail.folderId,
    exercises: detail.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      supersetGroup: exercise.supersetGroup,
      restSeconds: exercise.restSeconds,
      notes: exercise.notes,
      sets: exercise.sets.map((set) => ({
        setType: set.setType,
        targetMetrics: set.targetMetrics,
      })),
    })),
  };
}
