/**
 * Routinen und Ordner (#56). Eine Routine wird als Ganzes gespeichert: Name,
 * Übungen in Reihenfolge, Sätze mit Zielwerten.
 */
import * as z from 'zod';
import { EXERCISE_TYPES } from './exercises.ts';

export const SET_TYPES = ['warmup', 'normal', 'drop', 'failure'] as const;

const id = z.uuid();

/** Satzwerte, z. B. {"weight_kg": 80, "reps": 5}. Welche erlaubt sind, prüft die API je Übungstyp. */
export const metricsSchema = z
  .record(z.string().regex(/^[a-z][a-z_]{0,31}$/), z.number())
  .refine((value) => Object.keys(value).length <= 8, 'Zu viele Werte.');

const routineSetSchema = z.strictObject({
  setType: z.enum(SET_TYPES).default('normal'),
  targetMetrics: metricsSchema.default({}),
});

const routineExerciseSchema = z.strictObject({
  exerciseId: id,
  /** Gleiche Nummer = Supersatz. */
  supersetGroup: z.number().int().min(1).max(20).nullable().default(null),
  restSeconds: z.number().int().min(0).max(3600).nullable().default(null),
  notes: z.string().trim().max(1000).default(''),
  sets: z.array(routineSetSchema).max(30).default([]),
});

export const routineInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Bitte gib einen Namen ein.').max(100),
  notes: z.string().trim().max(2000).default(''),
  folderId: id.nullable().default(null),
  exercises: z.array(routineExerciseSchema).max(50).default([]),
});
export type RoutineInput = z.infer<typeof routineInputSchema>;

export const routineMoveSchema = z.strictObject({ folderId: id.nullable() });

export const folderInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Bitte gib einen Namen ein.').max(60),
  position: z.number().int().min(0).max(10_000).default(0),
});
export const folderUpdateSchema = folderInputSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Keine Änderung angegeben.');

// --- Antworten ----------------------------------------------------------------

export const folderSchema = z.object({ id, name: z.string(), position: z.number().int() });
export type Folder = z.infer<typeof folderSchema>;

export const routineSummarySchema = z.object({
  id,
  name: z.string(),
  folderId: id.nullable(),
  /** Namen der ersten Übungen für die Vorschau. */
  exerciseNames: z.array(z.string()),
  exerciseCount: z.number().int(),
  assignedByTrainer: z.boolean(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type RoutineSummary = z.infer<typeof routineSummarySchema>;

export const routineDetailSchema = z.object({
  id,
  name: z.string(),
  notes: z.string(),
  folderId: id.nullable(),
  assignedByTrainer: z.boolean(),
  updatedAt: z.iso.datetime({ offset: true }),
  exercises: z.array(
    z.object({
      id,
      exerciseId: id,
      name: z.string(),
      exerciseType: z.enum(EXERCISE_TYPES),
      thumbnail: z.string().nullable(),
      supersetGroup: z.number().int().nullable(),
      restSeconds: z.number().int().nullable(),
      notes: z.string(),
      sets: z.array(
        z.object({
          id,
          setType: z.enum(SET_TYPES),
          targetMetrics: z.record(z.string(), z.number()),
        }),
      ),
    }),
  ),
});
export type RoutineDetail = z.infer<typeof routineDetailSchema>;
