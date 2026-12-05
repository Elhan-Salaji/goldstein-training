/**
 * Zustand des Übungsformulars und die Umwandlung in API-Anfragen. Ohne
 * React, damit es sich direkt testen lässt.
 */
import type { ExerciseDetail, MasterData } from '@gt/contracts';
import type { FieldError } from '../lib/errors.ts';

export type ExerciseType = ExerciseDetail['exerciseType'];
export type MuscleRole = 'primary' | 'secondary';

export interface ExerciseForm {
  nameDe: string;
  instructionsDe: string;
  nameEn: string;
  instructionsEn: string;
  exerciseType: ExerciseType;
  categoryId: number | null;
  primaryMuscles: number[];
  secondaryMuscles: number[];
  equipment: number[];
}

export const TYPE_LABELS: Record<ExerciseType, string> = {
  weight_reps: 'Gewicht und Wiederholungen',
  bodyweight_reps: 'Körpergewicht und Wiederholungen',
  assisted_bodyweight: 'Körpergewicht mit Unterstützung',
  weighted_bodyweight: 'Körpergewicht mit Zusatzgewicht',
  duration: 'Dauer',
  distance_duration: 'Strecke und Dauer',
  weight_distance: 'Gewicht und Strecke',
};

export function emptyForm(): ExerciseForm {
  return {
    nameDe: '',
    instructionsDe: '',
    nameEn: '',
    instructionsEn: '',
    exerciseType: 'weight_reps',
    categoryId: null,
    primaryMuscles: [],
    secondaryMuscles: [],
    equipment: [],
  };
}

export function fromDetail(detail: ExerciseDetail): ExerciseForm {
  const text = (locale: 'de' | 'en') => detail.translations.find((t) => t.locale === locale);
  return {
    nameDe: text('de')?.name ?? '',
    instructionsDe: text('de')?.instructions ?? '',
    nameEn: text('en')?.name ?? '',
    instructionsEn: text('en')?.instructions ?? '',
    exerciseType: detail.exerciseType,
    categoryId: detail.category?.id ?? null,
    primaryMuscles: detail.primaryMuscles.map((m) => m.id),
    secondaryMuscles: detail.secondaryMuscles.map((m) => m.id),
    equipment: detail.equipment.map((e) => e.id),
  };
}

export function muscleRole(form: ExerciseForm, id: number): MuscleRole | null {
  if (form.primaryMuscles.includes(id)) return 'primary';
  if (form.secondaryMuscles.includes(id)) return 'secondary';
  return null;
}

/** Ein Klick schaltet weiter: keine Rolle, primär, sekundär, keine Rolle. */
export function cycleMuscle(form: ExerciseForm, id: number): ExerciseForm {
  const current = muscleRole(form, id);
  const without = (list: number[]) => list.filter((entry) => entry !== id);
  const primaryMuscles = without(form.primaryMuscles);
  const secondaryMuscles = without(form.secondaryMuscles);
  if (current === null) primaryMuscles.push(id);
  if (current === 'primary') secondaryMuscles.push(id);
  return { ...form, primaryMuscles, secondaryMuscles };
}

/** Eigene Übung: genau ein primärer Muskel (#143). Er fällt aus den weiteren Muskeln heraus. */
export function setPrimaryMuscle(form: ExerciseForm, id: number): ExerciseForm {
  return {
    ...form,
    primaryMuscles: [id],
    secondaryMuscles: form.secondaryMuscles.filter((entry) => entry !== id),
  };
}

/** Weitere Muskeln an- und abwählen. Der primäre Muskel lässt sich hier nicht wählen. */
export function toggleSecondaryMuscle(form: ExerciseForm, id: number): ExerciseForm {
  if (form.primaryMuscles.includes(id)) return form;
  return {
    ...form,
    secondaryMuscles: form.secondaryMuscles.includes(id)
      ? form.secondaryMuscles.filter((entry) => entry !== id)
      : [...form.secondaryMuscles, id],
  };
}

/** Was einer eigenen Übung vor dem Speichern fehlt (#143). Die Felder heißen wie in der API. */
export function ownExerciseProblems(form: ExerciseForm): FieldError[] {
  const problems: FieldError[] = [];
  if (form.nameDe.trim() === '') {
    problems.push({ field: 'translations.de.name', message: 'Bitte gib der Übung einen Namen.' });
  }
  if (form.primaryMuscles.length === 0) {
    problems.push({ field: 'primaryMuscles', message: 'Bitte wähle den primären Muskel.' });
  }
  return problems;
}

export interface MuscleSection {
  key: string;
  title: string;
  muscles: MasterData['muscles'];
}

/**
 * Muskeln nach Gruppen in Anzeigereihenfolge (#142, #157), innerhalb einer
 * Gruppe nach Name. Muskeln ohne bekannte Gruppe stehen am Ende unter „Weitere“.
 */
export function muscleSections(
  master: Pick<MasterData, 'muscleGroups' | 'muscles'>,
): MuscleSection[] {
  // Ein Zwischenspeicher von vor #142 kennt noch keine Gruppen.
  const groups = (master.muscleGroups as MasterData['muscleGroups'] | undefined) ?? [];
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');
  const known = new Set(groups.map((group) => group.id));
  const sections = groups.map((group) => ({
    key: group.key,
    title: group.name,
    muscles: master.muscles.filter((muscle) => muscle.groupId === group.id).sort(byName),
  }));
  const rest = master.muscles.filter((muscle) => !known.has(muscle.groupId)).sort(byName);
  if (rest.length > 0) sections.push({ key: 'weitere', title: 'Weitere', muscles: rest });
  return sections.filter((section) => section.muscles.length > 0);
}

export function toggleEquipment(form: ExerciseForm, id: number): ExerciseForm {
  return {
    ...form,
    equipment: form.equipment.includes(id)
      ? form.equipment.filter((entry) => entry !== id)
      : [...form.equipment, id],
  };
}

function translations(form: ExerciseForm) {
  const de = { name: form.nameDe.trim(), instructions: form.instructionsDe.trim() };
  if (form.nameEn.trim() === '') return { de };
  return { de, en: { name: form.nameEn.trim(), instructions: form.instructionsEn.trim() } };
}

export function toCreatePayload(form: ExerciseForm) {
  return {
    translations: translations(form),
    exerciseType: form.exerciseType,
    categoryId: form.categoryId,
    primaryMuscles: form.primaryMuscles,
    secondaryMuscles: form.secondaryMuscles,
    equipment: form.equipment,
  };
}

const sameSet = (a: number[], b: number[]) =>
  a.length === b.length && a.every((entry) => b.includes(entry));

/**
 * Nur geänderte Felder: Jede inhaltliche Änderung markiert eine wger-Übung als
 * bearbeitet (Namensnennung), unveränderte Felder sollen das nicht auslösen.
 * null, wenn sich nichts geändert hat.
 */
export function toUpdatePayload(
  initial: ExerciseForm,
  form: ExerciseForm,
): Partial<ReturnType<typeof toCreatePayload>> | null {
  const patch: Partial<ReturnType<typeof toCreatePayload>> = {};
  const textFields = ['nameDe', 'instructionsDe', 'nameEn', 'instructionsEn'] as const;
  if (textFields.some((field) => initial[field].trim() !== form[field].trim())) {
    patch.translations = translations(form);
  }
  if (initial.exerciseType !== form.exerciseType) patch.exerciseType = form.exerciseType;
  if (initial.categoryId !== form.categoryId) patch.categoryId = form.categoryId;
  if (
    !sameSet(initial.primaryMuscles, form.primaryMuscles) ||
    !sameSet(initial.secondaryMuscles, form.secondaryMuscles)
  ) {
    patch.primaryMuscles = form.primaryMuscles;
    patch.secondaryMuscles = form.secondaryMuscles;
  }
  if (!sameSet(initial.equipment, form.equipment)) patch.equipment = form.equipment;
  return Object.keys(patch).length === 0 ? null : patch;
}
