import { adminExerciseUpdateSchema, exerciseCreateSchema } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  cycleMuscle,
  emptyForm,
  type ExerciseForm,
  toCreatePayload,
  toggleEquipment,
  toUpdatePayload,
} from './exercise-form.ts';

const form = (changes: Partial<ExerciseForm> = {}): ExerciseForm => ({
  ...emptyForm(),
  nameDe: 'Bankdrücken',
  primaryMuscles: [4],
  secondaryMuscles: [5],
  equipment: [1],
  ...changes,
});

describe('Übungsformular', () => {
  it('Muskeln: keine Rolle, primär, sekundär, keine Rolle', () => {
    let state = form({ primaryMuscles: [], secondaryMuscles: [] });
    state = cycleMuscle(state, 7);
    expect([state.primaryMuscles, state.secondaryMuscles]).toEqual([[7], []]);
    state = cycleMuscle(state, 7);
    expect([state.primaryMuscles, state.secondaryMuscles]).toEqual([[], [7]]);
    state = cycleMuscle(state, 7);
    expect([state.primaryMuscles, state.secondaryMuscles]).toEqual([[], []]);
  });

  it('Geräte an- und abwählen', () => {
    expect(toggleEquipment(form(), 8).equipment).toEqual([1, 8]);
    expect(toggleEquipment(form(), 1).equipment).toEqual([]);
  });

  it('Neue Übung: gültig für die API, Englisch nur wenn ausgefüllt', () => {
    const payload = toCreatePayload(form({ nameDe: '  Bankdrücken ' }));
    expect(payload.translations).toEqual({ de: { name: 'Bankdrücken', instructions: '' } });
    expect(exerciseCreateSchema.safeParse(payload).success).toBe(true);
    const both = toCreatePayload(form({ nameEn: 'Bench Press' }));
    expect(both.translations.en).toEqual({ name: 'Bench Press', instructions: '' });
  });

  it('Änderung: nur geänderte Felder, Muskeln immer zusammen', () => {
    const initial = form();
    expect(toUpdatePayload(initial, form({ nameDe: 'Bankdrücken ' }))).toBeNull();
    expect(toUpdatePayload(initial, form({ equipment: [1] }))).toBeNull();

    const changed = toUpdatePayload(initial, cycleMuscle(initial, 4));
    expect(changed).toEqual({ primaryMuscles: [], secondaryMuscles: [5, 4] });
    expect(adminExerciseUpdateSchema.safeParse(changed).success).toBe(true);

    const text = toUpdatePayload(initial, form({ instructionsDe: 'Neu' }));
    expect(text).toEqual({ translations: { de: { name: 'Bankdrücken', instructions: 'Neu' } } });
  });
});
