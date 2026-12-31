/**
 * Lädt zu Übungs-IDs den Übungstyp und dessen erlaubte Messgrößen. Nur
 * gemeinsame und eigene, nicht gelöschte Übungen: Eine fremde eigene Übung gibt
 * es für den Nutzer nicht. Ausnahme ist, was schon in seinen Daten steckt.
 */
import type { MetricRule } from '@gt/domain';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { ownExerciseTypes, ownOrGlobal } from '../exercises/repository.ts';
import { exercise, exerciseTypeMetric, metricDefinition } from '../db/schema/index.ts';

export interface ExerciseRules {
  exerciseType: string;
  rules: MetricRule[];
}

export async function loadMetricRules(
  tx: Transaction,
  exerciseIds: readonly string[],
): Promise<Map<string, ExerciseRules>> {
  const result = new Map<string, ExerciseRules>();
  const unique = [...new Set(exerciseIds)];
  if (unique.length === 0) return result;

  const exercises = await tx
    .select({ id: exercise.id, exerciseType: exercise.exerciseType })
    .from(exercise)
    .where(
      and(
        inArray(exercise.id, unique),
        isNull(exercise.deletedAt),
        // Der Handelnde, nicht der Kunde: Trainer planen mit ihren eigenen Übungen.
        ownOrGlobal(sql`app.current_user_id()`),
      ),
    );
  const found = new Set(exercises.map((row) => row.id));
  exercises.push(
    ...(await ownExerciseTypes(
      tx,
      unique.filter((id) => !found.has(id)),
    )),
  );
  const types = [...new Set(exercises.map((row) => row.exerciseType))];
  const definitions =
    types.length === 0
      ? []
      : await tx
          .select({
            exerciseType: exerciseTypeMetric.exerciseType,
            key: exerciseTypeMetric.metricKey,
            required: exerciseTypeMetric.required,
            valueType: metricDefinition.valueType,
            min: metricDefinition.minValue,
            max: metricDefinition.maxValue,
          })
          .from(exerciseTypeMetric)
          .innerJoin(metricDefinition, eq(metricDefinition.key, exerciseTypeMetric.metricKey))
          .where(inArray(exerciseTypeMetric.exerciseType, types));

  for (const row of exercises) {
    result.set(row.id, {
      exerciseType: row.exerciseType,
      rules: definitions
        .filter((definition) => definition.exerciseType === row.exerciseType)
        .map(({ key, required, valueType, min, max }) => ({
          key,
          required,
          valueType: valueType === 'integer' ? 'integer' : 'decimal',
          min,
          max,
        })),
    });
  }
  return result;
}
