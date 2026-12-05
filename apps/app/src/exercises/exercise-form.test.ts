import { adminExerciseUpdateSchema, exerciseCreateSchema } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  cycleMuscle,
  emptyForm,
  muscleSections,
  type ExerciseForm,
  ownExerciseProblems,
  setPrimaryMuscle,
  toCreatePayload,
  toggleEquipment,
  toggleSecondaryMuscle,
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

describe('Eigene Übung (#143)', () => {
  it('genau ein primärer Muskel, er fällt aus den weiteren heraus', () => {
    let form = { ...emptyForm(), secondaryMuscles: [4, 5] };
    form = setPrimaryMuscle(form, 4);
    expect(form.primaryMuscles).toEqual([4]);
    expect(form.secondaryMuscles).toEqual([5]);
    form = setPrimaryMuscle(form, 12);
    expect(form.primaryMuscles).toEqual([12]);
  });

  it('weitere Muskeln: beliebig viele, der primäre bleibt außen vor', () => {
    let form = setPrimaryMuscle(emptyForm(), 10);
    form = toggleSecondaryMuscle(form, 8);
    form = toggleSecondaryMuscle(form, 11);
    form = toggleSecondaryMuscle(form, 106);
    expect(form.secondaryMuscles).toEqual([8, 11, 106]);
    expect(toggleSecondaryMuscle(form, 10)).toBe(form);
    expect(toggleSecondaryMuscle(form, 11).secondaryMuscles).toEqual([8, 106]);
  });

  it('Name und primärer Muskel sind Pflicht, die API nimmt das Ergebnis an', () => {
    expect(ownExerciseProblems(emptyForm()).map((entry) => entry.field)).toEqual([
      'translations.de.name',
      'primaryMuscles',
    ]);
    const form = setPrimaryMuscle({ ...emptyForm(), nameDe: 'Beinpresse einbeinig' }, 10);
    expect(ownExerciseProblems(form)).toEqual([]);
    expect(exerciseCreateSchema.safeParse(toCreatePayload(form)).success).toBe(true);
  });
});

describe('Muskeln nach Gruppen (#157)', () => {
  const muscle = (id: number, name: string, groupId: number) => ({
    id,
    name,
    nameLatin: '',
    isFront: true,
    groupId,
  });

  it('Gruppen in Anzeigereihenfolge, Muskeln nach Name, Unbekanntes am Ende', () => {
    const sections = muscleSections({
      muscleGroups: [
        { id: 1, key: 'chest', name: 'Brust' },
        { id: 6, key: 'legs', name: 'Beine' },
        { id: 2, key: 'back', name: 'Rücken' },
      ],
      muscles: [
        muscle(11, 'Oberschenkel hinten', 6),
        muscle(4, 'Brust', 1),
        muscle(106, 'Adduktoren', 6),
        muscle(99, 'Neu', 42),
        muscle(3, 'Sägemuskel', 1),
      ],
    });
    expect(sections.map((section) => [section.title, section.muscles.map((m) => m.name)])).toEqual([
      ['Brust', ['Brust', 'Sägemuskel']],
      ['Beine', ['Adduktoren', 'Oberschenkel hinten']],
      ['Weitere', ['Neu']],
    ]);
  });
});
