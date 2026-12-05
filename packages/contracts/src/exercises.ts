/**
 * Übungs-API (#42): Anfragen und Antworten. App, Admin-Ansicht und API nutzen
 * dieselben Schemas, die OpenAPI-Beschreibung entsteht daraus.
 */
import * as z from 'zod';

/** Welche Werte ein Satz hat. Die Messgrößen pro Typ stehen in exercise_type_metric. */
export const EXERCISE_TYPES = [
  'weight_reps',
  'bodyweight_reps',
  'assisted_bodyweight',
  'weighted_bodyweight',
  'duration',
  'distance_duration',
  'weight_distance',
] as const;

export const EXERCISE_STATUS = ['active', 'hidden'] as const;
export const EXERCISE_SOURCES = ['wger', 'admin', 'user'] as const;

/** Obergrenze eigener Übungen pro Nutzer (Schutz vor Missbrauch). */
export const MAX_OWN_EXERCISES = 500;

const id = z.uuid();
const smallId = z.number().int().min(1).max(32_767);
/** Query-Parameter kommen als Text. */
const queryId = z.coerce.number().int().min(1).max(32_767);

export const exerciseListQuerySchema = z.strictObject({
  /** Teil des Namens, deutsch oder englisch. */
  q: z.string().trim().max(100).optional(),
  muscle: queryId.optional(),
  /** Muskelgruppe der primären Muskeln (#142). */
  group: queryId.optional(),
  equipment: queryId.optional(),
  category: queryId.optional(),
  /** own: nur eigene, global: nur gemeinsame, sonst beide. */
  scope: z.enum(['all', 'own', 'global']).default('all'),
  /** hidden und all wirken nur für Admins, alle anderen sehen nur aktive. */
  status: z.enum(['active', 'hidden', 'all']).default('active'),
  /** true: nur Favoriten. */
  favorites: z.stringbool().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  /** Bestimmte Übungen, kommagetrennt (höchstens 100). Für den Offline-Speicher der App. */
  ids: z
    .string()
    .transform((value) => value.split(',').filter((part) => part !== ''))
    .pipe(z.array(z.uuid()).min(1).max(100))
    .optional(),
});
export type ExerciseListQuery = z.infer<typeof exerciseListQuerySchema>;

export const exerciseIdParamsSchema = z.strictObject({ id });

const translationSchema = z.strictObject({
  name: z.string().trim().min(1, 'Bitte gib einen Namen ein.').max(120),
  instructions: z.string().trim().max(5000).default(''),
});

const idList = z
  .array(smallId)
  .max(15)
  .refine((ids) => new Set(ids).size === ids.length, 'Einträge doppelt');

const exerciseFields = {
  translations: z.strictObject({ de: translationSchema, en: translationSchema.optional() }),
  exerciseType: z.enum(EXERCISE_TYPES),
  categoryId: smallId.nullable(),
  primaryMuscles: idList,
  secondaryMuscles: idList,
  equipment: idList,
};

type MuscleLists = {
  primaryMuscles?: number[] | undefined;
  secondaryMuscles?: number[] | undefined;
};

const noMuscleTwice = (value: MuscleLists) =>
  !(value.primaryMuscles ?? []).some((muscle) => (value.secondaryMuscles ?? []).includes(muscle));
const muscleTwiceMessage = {
  message: 'Ein Muskel ist entweder primär oder sekundär.',
  path: ['secondaryMuscles'],
};

const atLeastOne = (value: object) => Object.keys(value).length > 0;

/** Muskeln werden als Ganzes ersetzt, sonst könnte ein Muskel in beiden Listen landen. */
const musclesTogether = (value: MuscleLists) =>
  (value.primaryMuscles === undefined) === (value.secondaryMuscles === undefined);
const musclesTogetherMessage = {
  message: 'Primäre und sekundäre Muskeln bitte zusammen angeben.',
  path: ['primaryMuscles'],
};

export const exerciseCreateSchema = z
  .strictObject({
    ...exerciseFields,
    categoryId: exerciseFields.categoryId.default(null),
    primaryMuscles: idList.default([]),
    secondaryMuscles: idList.default([]),
    equipment: idList.default([]),
  })
  .refine(noMuscleTwice, muscleTwiceMessage);
export type ExerciseCreate = z.infer<typeof exerciseCreateSchema>;

/** Nur die angegebenen Felder ändern sich. Listen werden ersetzt, nicht ergänzt. */
export const exerciseUpdateSchema = z
  .strictObject(exerciseFields)
  .partial()
  .refine(atLeastOne, 'Keine Änderung angegeben.')
  .refine(musclesTogether, musclesTogetherMessage)
  .refine(noMuscleTwice, muscleTwiceMessage);
export type ExerciseUpdate = z.infer<typeof exerciseUpdateSchema>;

/** Admins können gemeinsame Übungen zusätzlich aus- und einblenden. */
export const adminExerciseUpdateSchema = z
  .strictObject({ ...exerciseFields, status: z.enum(EXERCISE_STATUS) })
  .partial()
  .refine(atLeastOne, 'Keine Änderung angegeben.')
  .refine(musclesTogether, musclesTogetherMessage)
  .refine(noMuscleTwice, muscleTwiceMessage);
export type AdminExerciseUpdate = z.infer<typeof adminExerciseUpdateSchema>;

// --- Antworten ----------------------------------------------------------------

const namedSchema = z.object({ id: z.number().int(), name: z.string() });

export const exerciseSummarySchema = z.object({
  id,
  name: z.string(),
  exerciseType: z.enum(EXERCISE_TYPES),
  source: z.enum(EXERCISE_SOURCES),
  status: z.enum(EXERCISE_STATUS),
  own: z.boolean(),
  category: namedSchema.nullable(),
  primaryMuscles: z.array(namedSchema),
  /** Für die Muskelstatistik offline (#144): sekundär zählt ein halber Satz. */
  secondaryMuscles: z.array(namedSchema),
  equipment: z.array(namedSchema),
  /** Pfad des Vorschaubilds relativ zur API, z. B. /media/<id>/thumb. */
  thumbnail: z.string().nullable(),
  /** Als Favorit markiert. Favoriten stehen in Listen oben. */
  favorite: z.boolean(),
});
export type ExerciseSummary = z.infer<typeof exerciseSummarySchema>;

export const exerciseListSchema = z.object({
  items: z.array(exerciseSummarySchema),
  total: z.number().int(),
});
export type ExerciseList = z.infer<typeof exerciseListSchema>;

const licenseSchema = z.object({
  name: z.string().nullable(),
  author: z.string().nullable(),
  url: z.string().nullable(),
});

export const exerciseImageSchema = z.object({
  id,
  main: z.boolean(),
  /** Pfade relativ zur API. */
  thumbnail: z.string(),
  full: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  license: licenseSchema,
  aiGenerated: z.boolean(),
});
export type ExerciseImage = z.infer<typeof exerciseImageSchema>;

export const exerciseDetailSchema = exerciseSummarySchema.extend({
  instructions: z.string(),
  translations: z.array(
    z.object({
      locale: z.enum(['de', 'en']),
      name: z.string(),
      instructions: z.string(),
      license: licenseSchema.omit({ url: true }),
    }),
  ),
  /** Angaben für die Namensnennung (CC-BY-SA). null bei eigenen Übungen. */
  license: licenseSchema.nullable(),
  /** Von einem Admin geändert: Bei wger-Übungen ist das in der Namensnennung anzugeben. */
  modified: z.boolean(),
  images: z.array(exerciseImageSchema),
});
export type ExerciseDetail = z.infer<typeof exerciseDetailSchema>;

/** Messgröße eines Übungstyps, z. B. weight_kg (Pflicht) bei weight_reps. */
export const typeMetricSchema = z.object({
  key: z.string(),
  required: z.boolean(),
  valueType: z.enum(['integer', 'decimal']),
  /** mass, count, time, length oder scale. */
  unitDimension: z.string(),
  min: z.number(),
  max: z.number(),
});
export type TypeMetric = z.infer<typeof typeMetricSchema>;

export const masterDataSchema = z.object({
  /** In Anzeigereihenfolge (#142). */
  muscleGroups: z.array(namedSchema.extend({ key: z.string() })),
  muscles: z.array(
    namedSchema.extend({ nameLatin: z.string(), isFront: z.boolean(), groupId: z.number().int() }),
  ),
  equipment: z.array(namedSchema),
  categories: z.array(namedSchema),
  /** Welche Werte ein Satz je Übungstyp hat, in Anzeigereihenfolge (ADR 0012). */
  exerciseTypes: z.array(
    z.object({ type: z.enum(EXERCISE_TYPES), metrics: z.array(typeMetricSchema) }),
  ),
});
export type MasterData = z.infer<typeof masterDataSchema>;

export const errorSchema = z.object({
  error: z.string(),
  fields: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});
