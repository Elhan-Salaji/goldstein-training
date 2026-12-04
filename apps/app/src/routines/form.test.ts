import type { TypeMetric } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  addExercise,
  addSet,
  cycleSetType,
  emptyForm,
  type FormExercise,
  formProblems,
  moveExercise,
  removeExercise,
  type RoutineForm,
  toggleSuperset,
  toInput,
} from './form.ts';

const kg: TypeMetric = {
  key: 'weight_kg',
  required: true,
  valueType: 'decimal',
  unitDimension: 'mass',
  min: 0,
  max: 1000,
};
const reps: TypeMetric = {
  key: 'reps',
  required: true,
  valueType: 'integer',
  unitDimension: 'count',
  min: 0,
  max: 1000,
};
const byType = { weight_reps: [kg, reps] };

const withExercises = (...names: string[]): RoutineForm =>
  names.reduce(
    (form, name) =>
      addExercise(form, { exerciseId: name, name, exerciseType: 'weight_reps', thumbnail: null }),
    { ...emptyForm(), name: 'Push' },
  );
const groups = (form: RoutineForm) => form.exercises.map((exercise) => exercise.supersetGroup);

describe('Routinen-Editor', () => {
  it('neue Übung mit drei leeren Sätzen', () => {
    const form = withExercises('a');
    expect(form.exercises[0]?.sets).toHaveLength(3);
    expect(toInput(form, byType).exercises[0]).toEqual({
      exerciseId: 'a',
      supersetGroup: null,
      restSeconds: null,
      notes: '',
      sets: [
        { setType: 'normal', targetMetrics: {} },
        { setType: 'normal', targetMetrics: {} },
        { setType: 'normal', targetMetrics: {} },
      ],
    });
  });

  it('verbindet und trennt Supersätze', () => {
    let form = withExercises('a', 'b', 'c', 'd');
    form = toggleSuperset(form, 0);
    expect(groups(form)).toEqual([1, 1, null, null]);
    form = toggleSuperset(form, 1);
    expect(groups(form)).toEqual([1, 1, 1, null]);
    form = toggleSuperset(form, 0);
    expect(groups(form)).toEqual([null, 1, 1, null]);
    form = toggleSuperset(form, 2);
    expect(groups(form)).toEqual([null, 1, 1, 1]);
  });

  it('Verschieben und Entfernen halten Supersätze gültig', () => {
    let form = toggleSuperset(withExercises('a', 'b', 'c'), 0);
    form = moveExercise(form, 2, -1);
    expect(form.exercises.map((exercise) => exercise.exerciseId)).toEqual(['a', 'c', 'b']);
    expect(groups(form)).toEqual([null, null, null]);
    form = toggleSuperset(form, 1);
    form = removeExercise(form, 2);
    expect(groups(form)).toEqual([null, null]);
    expect(moveExercise(form, 0, -1)).toBe(form);
  });

  it('prüft Name, Pause und Zielwerte', () => {
    const form = withExercises('a');
    const broken: RoutineForm = {
      ...form,
      name: ' ',
      exercises: form.exercises.map((exercise): FormExercise => ({
        ...exercise,
        rest: '90s',
        sets: [{ key: 'x', setType: 'normal', values: { weight_kg: 'viel' } }],
      })),
    };
    expect(formProblems(broken, byType).map((problem) => problem.field)).toEqual([
      'name',
      'exercises.0.restSeconds',
      'exercises.0.sets.0.targetMetrics.weight_kg',
    ]);
  });

  it('Zielwerte und Pause gehen als Zahlen raus', () => {
    const form = withExercises('a');
    const filled: RoutineForm = {
      ...form,
      exercises: form.exercises.map((exercise) => ({
        ...addSet({
          ...exercise,
          sets: [{ key: 'x', setType: 'warmup', values: { weight_kg: '40', reps: '10' } }],
        }),
        rest: '90',
      })),
    };
    const input = toInput(filled, byType).exercises[0];
    expect(input?.restSeconds).toBe(90);
    expect(input?.sets).toEqual([
      { setType: 'warmup', targetMetrics: { weight_kg: 40, reps: 10 } },
      { setType: 'normal', targetMetrics: { weight_kg: 40, reps: 10 } },
    ]);
  });

  it('Satzart wechselt reihum', () => {
    expect(cycleSetType('normal')).toBe('warmup');
    expect(cycleSetType('failure')).toBe('normal');
  });
});
