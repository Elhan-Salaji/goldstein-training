/**
 * Meilensteine verwalten (#63, ADR 0012). Ein Admin legt sie ohne Code an:
 * Regeltyp, Schwelle und bei Übungsregeln die Übung. Die Regeltypen müssen
 * zu @gt/domain (MILESTONE_METRICS) passen, ein Test prüft das.
 */
import * as z from 'zod';

export const MILESTONE_METRIC_LABELS = {
  workout_count: 'Anzahl Workouts',
  streak_weeks: 'Wochen in Folge',
  total_volume_kg: 'Gesamtvolumen (kg)',
  exercise_max_reps: 'Wiederholungen in einem Satz einer Übung',
  exercise_max_weight: 'Gewicht in einem Satz einer Übung (kg)',
} as const;

const threshold = z.number().positive('Die Schwelle muss größer als 0 sein.').max(10_000_000);

export const milestoneRuleSchema = z.discriminatedUnion('metric', [
  z.strictObject({
    metric: z.enum(['workout_count', 'streak_weeks', 'total_volume_kg']),
    threshold,
  }),
  z.strictObject({
    metric: z.enum(['exercise_max_reps', 'exercise_max_weight']),
    exerciseId: z.uuid('Bitte wähle eine Übung.'),
    threshold,
  }),
]);
export type MilestoneRuleInput = z.infer<typeof milestoneRuleSchema>;

export const milestoneCreateSchema = z.strictObject({
  /** Fester Schlüssel, z. B. "erster-klimmzug". Lässt sich später nicht ändern. */
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Nur Kleinbuchstaben, Ziffern und Bindestriche.')
    .max(60),
  name: z.string().trim().min(1, 'Bitte gib einen Namen ein.').max(80),
  description: z.string().trim().max(300).default(''),
  rule: milestoneRuleSchema,
  active: z.boolean().default(true),
});
export type MilestoneCreate = z.infer<typeof milestoneCreateSchema>;

export const milestoneUpdateSchema = milestoneCreateSchema
  .omit({ key: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Keine Änderung angegeben.');
export type MilestoneUpdate = z.infer<typeof milestoneUpdateSchema>;

export const adminMilestoneSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  name: z.string(),
  description: z.string(),
  rule: milestoneRuleSchema,
  active: z.boolean(),
  /** Name der Übung bei Übungsregeln. */
  exerciseName: z.string().nullable(),
});
export type AdminMilestone = z.infer<typeof adminMilestoneSchema>;
