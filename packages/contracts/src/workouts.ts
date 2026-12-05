/**
 * Workouts (#57). Ein Workout wird wie eine Routine als Ganzes gespeichert.
 * Die App hält den Stand beim Loggen und schickt ihn bei jeder Änderung
 * (später über die Offline-Sync, ADR 0008).
 */
import * as z from 'zod';
import { EXERCISE_TYPES } from './exercises.ts';
import { metricsSchema, SET_TYPES } from './routines.ts';

const id = z.uuid();
const timestamp = z.iso.datetime({ offset: true });

export const RECORD_TYPES = [
  'heaviest_weight',
  'best_e1rm',
  'most_reps',
  'best_set_volume',
  'best_workout_volume',
] as const;

/** Leeres Workout oder aus einer Routine. Die ID darf die App vergeben (offline, idempotent). */
export const workoutStartSchema = z.strictObject({
  id: id.optional(),
  routineId: id.nullable().default(null),
  name: z.string().trim().min(1).max(100).optional(),
  startedAt: timestamp.optional(),
});
export type WorkoutStart = z.infer<typeof workoutStartSchema>;

const workoutSetInputSchema = z.strictObject({
  setType: z.enum(SET_TYPES).default('normal'),
  metrics: metricsSchema.default({}),
  /** Abgehakt. Nur abgehakte Sätze zählen für Volumen und Rekorde. */
  completed: z.boolean().default(false),
});

const workoutExerciseInputSchema = z.strictObject({
  exerciseId: id,
  supersetGroup: z.number().int().min(1).max(20).nullable().default(null),
  restSeconds: z.number().int().min(0).max(3600).nullable().default(null),
  notes: z.string().trim().max(1000).default(''),
  sets: z.array(workoutSetInputSchema).max(30).default([]),
});

export const workoutInputSchema = z
  .strictObject({
    name: z.string().trim().min(1, 'Bitte gib einen Namen ein.').max(100),
    notes: z.string().trim().max(2000).default(''),
    startedAt: timestamp,
    endedAt: timestamp.nullable().default(null),
    exercises: z.array(workoutExerciseInputSchema).max(50).default([]),
  })
  .refine(
    (value) => value.endedAt === null || Date.parse(value.endedAt) >= Date.parse(value.startedAt),
    { message: 'Das Ende liegt vor dem Start.', path: ['endedAt'] },
  );
export type WorkoutInput = z.infer<typeof workoutInputSchema>;

export const workoutFinishSchema = z.strictObject({ endedAt: timestamp.optional() });

export const workoutListQuerySchema = z.strictObject({
  /** Nur Workouts, die vor diesem Zeitpunkt begonnen haben (Blättern). */
  before: timestamp.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const calendarQuerySchema = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Monat als JJJJ-MM.'),
});

// --- Antworten ----------------------------------------------------------------

const setSchema = z.object({
  id,
  setType: z.enum(SET_TYPES),
  metrics: z.record(z.string(), z.number()),
  completed: z.boolean(),
});

const previousSetSchema = z.object({
  setType: z.enum(SET_TYPES),
  metrics: z.record(z.string(), z.number()),
});

const recordSchema = z.object({
  exerciseId: id,
  type: z.enum(RECORD_TYPES),
  value: z.number(),
  /** null bei best_workout_volume. */
  setId: id.nullable(),
});

export const workoutDetailSchema = z.object({
  id,
  name: z.string(),
  notes: z.string(),
  routineId: id.nullable(),
  startedAt: timestamp,
  endedAt: timestamp.nullable(),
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
      sets: z.array(setSchema),
      /** Sätze dieser Übung aus dem letzten abgeschlossenen Workout davor. */
      previousSets: z.array(previousSetSchema),
    }),
  ),
  /** Rekorde, die in diesem Workout aufgestellt wurden. */
  records: z.array(recordSchema),
});
export type WorkoutDetail = z.infer<typeof workoutDetailSchema>;

export const previousSetsQuerySchema = z.strictObject({ exerciseId: id });

/** Sätze einer Übung aus dem letzten abgeschlossenen Workout vor diesem, z. B. für eine neu hinzugefügte Übung (#141). */
export const previousSetsSchema = z.object({
  exerciseId: id,
  sets: z.array(previousSetSchema),
});
export type PreviousSets = z.infer<typeof previousSetsSchema>;

export const workoutSummarySchema = z.object({
  id,
  name: z.string(),
  /** Aus welcher Routine gestartet, für „Heute dran“ auf der Startseite. */
  routineId: id.nullable(),
  startedAt: timestamp,
  endedAt: timestamp.nullable(),
  exerciseNames: z.array(z.string()),
  exerciseCount: z.number().int(),
  completedSets: z.number().int(),
  volumeKg: z.number(),
  recordCount: z.number().int(),
});
export type WorkoutSummary = z.infer<typeof workoutSummarySchema>;

export const milestoneAchievedSchema = z.object({
  id,
  key: z.string(),
  name: z.string(),
  description: z.string(),
});

export const workoutFinishResultSchema = z.object({
  workout: workoutDetailSchema,
  newRecords: z.array(recordSchema),
  newMilestones: z.array(milestoneAchievedSchema),
});
export type WorkoutFinishResult = z.infer<typeof workoutFinishResultSchema>;

export const calendarSchema = z.object({
  month: z.string(),
  days: z.array(z.object({ date: z.string(), workouts: z.number().int() })),
});
export type Calendar = z.infer<typeof calendarSchema>;
