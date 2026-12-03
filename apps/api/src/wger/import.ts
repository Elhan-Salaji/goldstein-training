/**
 * Schreibt wger-Daten in die Datenbank. Wiederholbar: Übungen werden über
 * (source, source_ref) gefunden und aktualisiert, ihre ID bleibt gleich.
 * Läuft als Rolle migrator (Eigentümer der Tabellen, ohne RLS), weil ein
 * Import keine Nutzeraktion ist.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  equipment,
  exercise,
  exerciseCategory,
  exerciseEquipment,
  exerciseMuscle,
  exerciseTranslation,
  muscle,
} from '../db/schema/index.ts';
import { CATEGORIES, EQUIPMENT, type ImportedExercise, MUSCLES } from './transform.ts';

export interface WgerMuscle {
  id: number;
  name: string;
  is_front: boolean;
}

export async function importMasterData(db: Database, muscles: WgerMuscle[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [id, item] of Object.entries(CATEGORIES)) {
      await tx
        .insert(exerciseCategory)
        .values({ id: Number(id), ...item })
        .onConflictDoUpdate({ target: exerciseCategory.id, set: item });
    }
    for (const [id, item] of Object.entries(EQUIPMENT)) {
      await tx
        .insert(equipment)
        .values({ id: Number(id), ...item })
        .onConflictDoUpdate({ target: equipment.id, set: item });
    }
    for (const source of muscles) {
      const names = MUSCLES[source.id];
      if (names === undefined) continue;
      const values = { ...names, nameLatin: source.name, isFront: source.is_front };
      await tx
        .insert(muscle)
        .values({ id: source.id, ...values })
        .onConflictDoUpdate({ target: muscle.id, set: values });
    }
  });
}

export interface ImportResult {
  created: number;
  updated: number;
}

export async function importExercises(
  db: Database,
  items: ImportedExercise[],
): Promise<ImportResult> {
  const result: ImportResult = { created: 0, updated: 0 };
  for (const item of items) {
    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: exercise.id, adminEditedAt: exercise.adminEditedAt })
        .from(exercise)
        .where(and(eq(exercise.source, 'wger'), eq(exercise.sourceRef, item.sourceRef)));

      const licenseValues = {
        license: item.license,
        licenseAuthor: item.licenseAuthor,
        licenseUrl: item.licenseUrl,
      };
      const values = { ...licenseValues, categoryId: item.categoryId };
      let id: string;
      if (existing[0] === undefined) {
        const [row] = await tx
          .insert(exercise)
          .values({
            source: 'wger',
            sourceRef: item.sourceRef,
            exerciseType: item.exerciseType,
            ...values,
          })
          .returning({ id: exercise.id });
        if (row === undefined) throw new Error(`Import fehlgeschlagen: ${item.sourceRef}`);
        id = row.id;
        result.created++;
      } else {
        id = existing[0].id;
        result.updated++;
        if (existing[0].adminEditedAt !== null) {
          // Von einem Admin bearbeitet: Inhalte bleiben, nur die Lizenzangaben folgen wger.
          await tx
            .update(exercise)
            .set({ ...licenseValues, updatedAt: sql`now()` })
            .where(eq(exercise.id, id));
          return;
        }
        await tx
          .update(exercise)
          .set({
            ...values,
            // Von Admins korrigierte Typen bleiben.
            exerciseType: sql`case when ${exercise.exerciseTypeManual} then ${exercise.exerciseType} else ${item.exerciseType} end`,
            updatedAt: sql`now()`,
          })
          .where(eq(exercise.id, id));
      }

      await tx.delete(exerciseTranslation).where(eq(exerciseTranslation.exerciseId, id));
      await tx.delete(exerciseMuscle).where(eq(exerciseMuscle.exerciseId, id));
      await tx.delete(exerciseEquipment).where(eq(exerciseEquipment.exerciseId, id));
      await tx
        .insert(exerciseTranslation)
        .values(item.translations.map((translation) => ({ exerciseId: id, ...translation })));
      if (item.muscles.length > 0) {
        await tx
          .insert(exerciseMuscle)
          .values(item.muscles.map((entry) => ({ exerciseId: id, ...entry })));
      }
      if (item.equipmentIds.length > 0) {
        await tx
          .insert(exerciseEquipment)
          .values(item.equipmentIds.map((equipmentId) => ({ exerciseId: id, equipmentId })));
      }
    });
  }
  return result;
}
