/**
 * Lädt zu Übungs-IDs den Übungstyp und dessen erlaubte Messgrößen. Nur
 * sichtbare, nicht gelöschte Übungen (RLS): Eine fremde eigene Übung gibt es
 * für den Nutzer nicht.
 */
import type { MetricRule } from '@gt/domain';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { ownExerciseTypes } from '../exercises/repository.ts';
import { exercise, exerciseTypeMetric, metricDefinition } from '../db/schema/index.ts';

export interface ExerciseRules {
  exerciseType: string;
  rules: MetricRule[];
}

export async function loadMetricRules(
  tx: Transaction,
  exerciseIds: readonly string[],
  /** Weitere zulässige Übungen mit Typ, etwa die einer bestehenden Routine. */
  extra: readonly { id: string; exerciseType: string }[] = [],
): Promise<Map<string, ExerciseRules>> {
  const result = new Map<string, ExerciseRules>();
  const unique = [...new Set(exerciseIds)];
  if (unique.length === 0) return result;

  const exercises = await tx
    .select({ id: exercise.id, exerciseType: exercise.exerciseType })
    .from(exercise)
    .where(and(inArray(exercise.id, unique), isNull(exercise.deletedAt)));
  const found = new Set(exercises.map((row) => row.id));
  exercises.push(
    ...(await ownExerciseTypes(
      tx,
      unique.filter((id) => !found.has(id)),
    )),
  );
  for (const row of extra) {
    if (unique.includes(row.id) && !exercises.some((known) => known.id === row.id)) {
      exercises.push(row);
    }
  }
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
