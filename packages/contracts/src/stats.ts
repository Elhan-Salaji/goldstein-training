/**
 * Statistiken (#58) und Fortschritt bei Meilensteinen. Alles wird aus den
 * abgeschlossenen Workouts berechnet, Aufwärmsätze zählen nicht.
 */
import * as z from 'zod';
import { EXERCISE_TYPES } from './exercises.ts';
import { RECORD_TYPES } from './workouts.ts';
import { SET_TYPES } from './routines.ts';

const id = z.uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const STAT_RANGES = ['1m', '3m', '1y', 'all'] as const;
export type StatRange = (typeof STAT_RANGES)[number];

export const statRangeQuerySchema = z.strictObject({
  range: z.enum(STAT_RANGES).default('3m'),
});

export const exerciseStatsSchema = z.object({
  exerciseId: id,
  name: z.string(),
  exerciseType: z.enum(EXERCISE_TYPES),
  /** Aktuelle Bestwerte (unabhängig vom Zeitraum). */
  records: z.array(
    z.object({
      type: z.enum(RECORD_TYPES),
      value: z.number(),
      achievedAt: z.iso.datetime({ offset: true }),
      workoutId: id.nullable(),
    }),
  ),
  /** Ein Punkt pro Workout im Zeitraum, für Diagramme. */
  series: z.array(
    z.object({
      workoutId: id,
      date: day,
      heaviestWeightKg: z.number().nullable(),
      bestE1rmKg: z.number().nullable(),
      maxReps: z.number().int().nullable(),
      volumeKg: z.number(),
    }),
  ),
  /** Die letzten Einheiten mit allen Sätzen, neueste zuerst (höchstens 10). */
  sessions: z.array(
    z.object({
      workoutId: id,
      date: day,
      sets: z.array(
        z.object({ setType: z.enum(SET_TYPES), metrics: z.record(z.string(), z.number()) }),
      ),
    }),
  ),
});
export type ExerciseStats = z.infer<typeof exerciseStatsSchema>;

export const overviewStatsSchema = z.object({
  range: z.enum(STAT_RANGES),
  workouts: z.number().int(),
  completedSets: z.number().int(),
  volumeKg: z.number(),
  durationSeconds: z.number().int(),
  /** Wochen in Folge mit mindestens einem Workout (unabhängig vom Zeitraum). */
  streakWeeks: z.number().int(),
  /** Pro Woche (Montag als Datum), nur Wochen mit Training. */
  weeks: z.array(z.object({ weekStart: day, workouts: z.number().int(), volumeKg: z.number() })),
  /** Sätze pro Muskel: Hauptmuskel zählt 1, Hilfsmuskel 0,5. */
  muscles: z.array(z.object({ muscleId: z.number().int(), name: z.string(), sets: z.number() })),
});
export type OverviewStats = z.infer<typeof overviewStatsSchema>;

/** Monat als JJJJ-MM in Berliner Zeit (#144). */
export const monthStatsQuerySchema = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Monat als JJJJ-MM.'),
});

const monthTotalsSchema = z.object({
  workouts: z.number().int(),
  durationSeconds: z.number().int(),
  volumeKg: z.number(),
  /** Abgehakte Sätze ohne Aufwärmsätze. */
  completedSets: z.number().int(),
});
export type MonthTotals = z.infer<typeof monthTotalsSchema>;

/** Monatsüberblick (#144): Summen, Vormonat zum Vergleich, Sätze pro Muskelgruppe und Muskel. */
export const monthStatsSchema = z.object({
  month: z.string(),
  totals: monthTotalsSchema,
  /** Der ganze Vormonat. */
  previous: monthTotalsSchema,
  /** Alle Gruppen in Anzeigereihenfolge, auch ohne Sätze. Primär zählt 1, sekundär 0,5. */
  muscleGroups: z.array(
    z.object({ groupId: z.number().int(), name: z.string(), sets: z.number() }),
  ),
  /** Nur trainierte Muskeln, meiste Sätze zuerst. */
  muscles: z.array(
    z.object({
      muscleId: z.number().int(),
      groupId: z.number().int(),
      name: z.string(),
      sets: z.number(),
    }),
  ),
});
export type MonthStats = z.infer<typeof monthStatsSchema>;

export const milestoneProgressSchema = z.object({
  id,
  key: z.string(),
  name: z.string(),
  description: z.string(),
  achievedAt: z.iso.datetime({ offset: true }).nullable(),
  current: z.number(),
  threshold: z.number(),
  /** 0 bis 1. */
  ratio: z.number(),
});
export type MilestoneProgressItem = z.infer<typeof milestoneProgressSchema>;
