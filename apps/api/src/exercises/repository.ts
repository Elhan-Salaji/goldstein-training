/**
 * Datenbankzugriffe für Übungen. Alle Funktionen laufen in einer Transaktion
 * von asUser(), die RLS-Policies (schema/uebungen.ts) gelten also immer mit.
 * Die Bedingungen hier filtern fachlich (gelöscht, eigene oder gemeinsame),
 * die Rechte setzt die Datenbank durch.
 */
import type {
  AdminExerciseUpdate,
  ExerciseCreate,
  ExerciseDetail,
  ExerciseList,
  ExerciseListQuery,
  ExerciseSummary,
  MasterData,
} from '@gt/contracts';
import { EXERCISE_TYPES } from '@gt/contracts';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Transaction } from '../db/client.ts';
import {
  exerciseFavorite,
  equipment,
  exercise,
  exerciseCategory,
  exerciseEquipment,
  exerciseMedia,
  exerciseMuscle,
  exerciseTranslation,
  exerciseTypeMetric,
  media,
  metricDefinition,
  muscle,
  muscleGroup,
} from '../db/schema/index.ts';

export const mediaPath = (id: string, variant: 'full' | 'thumb') => `/media/${id}/${variant}`;

type Named = { id: number; name: string };

const de = alias(exerciseTranslation, 'de');
const en = alias(exerciseTranslation, 'en');
const displayName = sql<string>`coalesce(${de.name}, ${en.name}, '')`;

/** % und _ sind in LIKE Platzhalter, im Suchtext aber gemeint, wie sie dastehen. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const summaryColumns = {
  id: exercise.id,
  name: displayName,
  exerciseType: exercise.exerciseType,
  source: exercise.source,
  status: exercise.status,
  ownerId: exercise.ownerId,
  categoryId: exerciseCategory.id,
  categoryName: exerciseCategory.nameDe,
  // Die RLS zeigt nur eigene Favoriten.
  favorite: sql<boolean>`exists (select 1 from exercise_favorite f where f.exercise_id = ${exercise.id})`,
};

type SummaryRow = {
  favorite: boolean;
  id: string;
  name: string;
  exerciseType: string;
  source: ExerciseSummary['source'];
  status: ExerciseSummary['status'];
  ownerId: string | null;
  categoryId: number | null;
  categoryName: string | null;
};

/** Muskeln und Geräte für mehrere Übungen auf einmal laden. */
async function loadRelations(tx: Transaction, ids: string[]) {
  if (ids.length === 0) {
    return {
      muscles: new Map<string, { primary: Named[]; secondary: Named[] }>(),
      gear: new Map<string, Named[]>(),
      thumbnails: new Map<string, string>(),
    };
  }
  const muscleRows = await tx
    .select({
      exerciseId: exerciseMuscle.exerciseId,
      id: muscle.id,
      name: muscle.nameDe,
      role: exerciseMuscle.role,
    })
    .from(exerciseMuscle)
    .innerJoin(muscle, eq(muscle.id, exerciseMuscle.muscleId))
    .where(inArray(exerciseMuscle.exerciseId, ids))
    .orderBy(asc(muscle.nameDe));
  const gearRows = await tx
    .select({ exerciseId: exerciseEquipment.exerciseId, id: equipment.id, name: equipment.nameDe })
    .from(exerciseEquipment)
    .innerJoin(equipment, eq(equipment.id, exerciseEquipment.equipmentId))
    .where(inArray(exerciseEquipment.exerciseId, ids))
    .orderBy(asc(equipment.nameDe));

  const muscles = new Map<string, { primary: Named[]; secondary: Named[] }>();
  for (const row of muscleRows) {
    const entry = muscles.get(row.exerciseId) ?? { primary: [], secondary: [] };
    entry[row.role].push({ id: row.id, name: row.name });
    muscles.set(row.exerciseId, entry);
  }
  // Vorschaubild: Hauptbild, sonst das erste. Nur sichtbare Medien (RLS).
  const imageRows = await tx
    .select({ exerciseId: exerciseMedia.exerciseId, mediaId: exerciseMedia.mediaId })
    .from(exerciseMedia)
    .innerJoin(media, eq(media.id, exerciseMedia.mediaId))
    .where(inArray(exerciseMedia.exerciseId, ids))
    .orderBy(desc(exerciseMedia.isMain), asc(exerciseMedia.position));
  const thumbnails = new Map<string, string>();
  for (const row of imageRows) {
    if (!thumbnails.has(row.exerciseId)) {
      thumbnails.set(row.exerciseId, mediaPath(row.mediaId, 'thumb'));
    }
  }

  const gear = new Map<string, Named[]>();
  for (const row of gearRows) {
    gear.set(row.exerciseId, [...(gear.get(row.exerciseId) ?? []), { id: row.id, name: row.name }]);
  }
  return { muscles, gear, thumbnails };
}

function toSummary(
  row: SummaryRow,
  userId: string,
  relations: Awaited<ReturnType<typeof loadRelations>>,
): ExerciseSummary {
  return {
    id: row.id,
    name: row.name,
    exerciseType: row.exerciseType as ExerciseSummary['exerciseType'],
    source: row.source,
    status: row.status,
    own: row.ownerId === userId,
    category: row.categoryId === null ? null : { id: row.categoryId, name: row.categoryName ?? '' },
    primaryMuscles: relations.muscles.get(row.id)?.primary ?? [],
    secondaryMuscles: relations.muscles.get(row.id)?.secondary ?? [],
    equipment: relations.gear.get(row.id) ?? [],
    thumbnail: relations.thumbnails.get(row.id) ?? null,
    favorite: row.favorite,
  };
}

function baseSelect(tx: Transaction) {
  return tx
    .select(summaryColumns)
    .from(exercise)
    .leftJoin(de, and(eq(de.exerciseId, exercise.id), eq(de.locale, 'de')))
    .leftJoin(en, and(eq(en.exerciseId, exercise.id), eq(en.locale, 'en')))
    .leftJoin(exerciseCategory, eq(exerciseCategory.id, exercise.categoryId));
}

export async function listExercises(
  tx: Transaction,
  userId: string,
  query: ExerciseListQuery,
): Promise<ExerciseList> {
  const conditions: SQL[] = [isNull(exercise.deletedAt)];
  if (query.q !== undefined && query.q !== '') {
    const pattern = `%${escapeLike(query.q)}%`;
    const match = or(ilike(de.name, pattern), ilike(en.name, pattern));
    if (match !== undefined) conditions.push(match);
  }
  if (query.muscle !== undefined) {
    conditions.push(sql`exists (select 1 from ${exerciseMuscle} m
      where m.exercise_id = ${exercise.id} and m.muscle_id = ${query.muscle})`);
  }
  if (query.group !== undefined) {
    conditions.push(sql`exists (select 1 from ${exerciseMuscle} m
      join ${muscle} on ${muscle.id} = m.muscle_id
      where m.exercise_id = ${exercise.id} and m.role = 'primary'
        and ${muscle.groupId} = ${query.group})`);
  }
  if (query.equipment !== undefined) {
    conditions.push(sql`exists (select 1 from ${exerciseEquipment} g
      where g.exercise_id = ${exercise.id} and g.equipment_id = ${query.equipment})`);
  }
  if (query.category !== undefined) conditions.push(eq(exercise.categoryId, query.category));
  if (query.ids !== undefined) conditions.push(inArray(exercise.id, query.ids));
  if (query.scope === 'own') conditions.push(eq(exercise.ownerId, userId));
  if (query.scope === 'global') conditions.push(isNull(exercise.ownerId));
  if (query.status !== 'all') conditions.push(eq(exercise.status, query.status));
  if (query.favorites === true) conditions.push(summaryColumns.favorite);
  const where = and(...conditions);

  const rows = await baseSelect(tx)
    .where(where)
    // Favoriten zuerst, dann Übungen mit deutschem Namen (#123): Ohne das
    // beginnt die Liste mit englischen Namen und Ziffern aus wger. Dann nach Name.
    .orderBy(
      desc(summaryColumns.favorite),
      sql`${de.name} is null`,
      sql`lower(${displayName})`,
      asc(exercise.id),
    )
    .limit(query.limit)
    .offset(query.offset);
  const [counted] = await tx
    .select({ total: count() })
    .from(exercise)
    .leftJoin(de, and(eq(de.exerciseId, exercise.id), eq(de.locale, 'de')))
    .leftJoin(en, and(eq(en.exerciseId, exercise.id), eq(en.locale, 'en')))
    .where(where);

  const relations = await loadRelations(
    tx,
    rows.map((row) => row.id),
  );
  const items = rows.map((row) => toSummary(row, userId, relations));
  const references = wantsReferences(query)
    ? await referencedSummaries(
        tx,
        (query.ids ?? []).filter((id) => !items.some((item) => item.id === id)),
      )
    : [];
  return {
    items: [...items, ...references].slice(0, query.limit),
    total: (counted?.total ?? 0) + references.length,
  };
}

/** Nur der reine Abruf bestimmter Übungen, keine Suche und keine eigene Liste. */
function wantsReferences(query: ExerciseListQuery): boolean {
  return (
    query.ids !== undefined &&
    query.offset === 0 &&
    query.scope === 'all' &&
    query.favorites !== true &&
    [query.q, query.muscle, query.group, query.equipment, query.category].every(
      (filter) => filter === undefined || filter === '',
    )
  );
}

/**
 * Übungen, die nur noch als Verweis in eigenen Routinen oder Workouts stecken
 * (Trainer, gelöschtes Konto, gelöscht, ausgeblendet): was die App zum Anzeigen,
 * Loggen und für die Muskelstatistik braucht, sonst nichts. status 'hidden'
 * heißt: nicht in die eigene Übungsliste.
 */
async function referencedSummaries(tx: Transaction, ids: string[]): Promise<ExerciseSummary[]> {
  if (ids.length === 0) return [];
  const found = await tx.execute<{
    id: string;
    source: ExerciseSummary['source'];
    name: string;
    exercise_type: ExerciseSummary['exerciseType'];
    primary_muscles: number[];
    secondary_muscles: number[];
  }>(sql`select * from app.own_exercise_infos(${`{${ids.join(',')}}`}::uuid[])`);
  if (found.rows.length === 0) return [];
  const names = new Map(
    (await tx.select({ id: muscle.id, name: muscle.nameDe }).from(muscle)).map((row) => [
      row.id,
      row.name,
    ]),
  );
  const named = (list: number[]) => list.map((id) => ({ id, name: names.get(id) ?? '' }));
  return found.rows.map((row) => ({
    id: row.id,
    name: row.name,
    exerciseType: row.exercise_type,
    source: row.source,
    status: 'hidden',
    own: false,
    category: null,
    primaryMuscles: named(row.primary_muscles),
    secondaryMuscles: named(row.secondary_muscles),
    equipment: [],
    thumbnail: null,
    favorite: false,
  }));
}

/** Typen der Übungen, die in dieser Routine schon stecken. Sie bleiben speicherbar. */
export async function routineExerciseTypes(
  tx: Transaction,
  routineId: string,
): Promise<{ id: string; exerciseType: string }[]> {
  const result = await tx.execute<{ id: string; exercise_type: string }>(
    sql`select id, exercise_type from app.routine_exercise_types(${routineId}::uuid)`,
  );
  return result.rows.map((row) => ({ id: row.id, exerciseType: row.exercise_type }));
}

export async function getExercise(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<ExerciseDetail | null> {
  const [row] = await baseSelect(tx)
    .where(and(eq(exercise.id, id), isNull(exercise.deletedAt)))
    .limit(1);
  if (row === undefined) return null;
  const [meta] = await tx
    .select({
      license: exercise.license,
      licenseAuthor: exercise.licenseAuthor,
      licenseUrl: exercise.licenseUrl,
      adminEditedAt: exercise.adminEditedAt,
    })
    .from(exercise)
    .where(eq(exercise.id, id));
  const translations = await tx
    .select()
    .from(exerciseTranslation)
    .where(eq(exerciseTranslation.exerciseId, id))
    .orderBy(asc(exerciseTranslation.locale));
  const relations = await loadRelations(tx, [id]);
  const images = await tx
    .select({
      id: media.id,
      main: exerciseMedia.isMain,
      width: media.width,
      height: media.height,
      license: media.license,
      licenseAuthor: media.licenseAuthor,
      licenseUrl: media.licenseUrl,
      aiGenerated: media.aiGenerated,
    })
    .from(exerciseMedia)
    .innerJoin(media, eq(media.id, exerciseMedia.mediaId))
    .where(eq(exerciseMedia.exerciseId, id))
    .orderBy(desc(exerciseMedia.isMain), asc(exerciseMedia.position));
  const shown =
    translations.find((entry) => entry.locale === 'de') ??
    translations.find((entry) => entry.locale === 'en');

  return {
    ...toSummary(row, userId, relations),
    instructions: shown?.instructions ?? '',
    secondaryMuscles: relations.muscles.get(id)?.secondary ?? [],
    translations: translations.map((entry) => ({
      locale: entry.locale as 'de' | 'en',
      name: entry.name,
      instructions: entry.instructions,
      license: { name: entry.license, author: entry.licenseAuthor },
    })),
    license:
      row.source === 'wger'
        ? {
            name: meta?.license ?? null,
            author: meta?.licenseAuthor ?? null,
            url: meta?.licenseUrl ?? null,
          }
        : null,
    modified: meta?.adminEditedAt !== null && meta?.adminEditedAt !== undefined,
    images: images.map((image) => ({
      id: image.id,
      main: image.main,
      thumbnail: mediaPath(image.id, 'thumb'),
      full: mediaPath(image.id, 'full'),
      width: image.width,
      height: image.height,
      license: { name: image.license, author: image.licenseAuthor, url: image.licenseUrl },
      aiGenerated: image.aiGenerated,
    })),
  };
}

type Content = {
  [K in 'translations' | 'primaryMuscles' | 'secondaryMuscles' | 'equipment']?:
    ExerciseCreate[K] | undefined;
};

/** Ersetzt die angegebenen Teile. Übersetzungen werden pro Sprache überschrieben. */
async function writeContent(tx: Transaction, id: string, input: Content): Promise<void> {
  if (input.translations !== undefined) {
    for (const [locale, text] of Object.entries(input.translations)) {
      if (text === undefined) continue;
      await tx
        .insert(exerciseTranslation)
        .values({ exerciseId: id, locale, name: text.name, instructions: text.instructions })
        .onConflictDoUpdate({
          target: [exerciseTranslation.exerciseId, exerciseTranslation.locale],
          set: { name: text.name, instructions: text.instructions },
        });
    }
  }
  if (input.primaryMuscles !== undefined && input.secondaryMuscles !== undefined) {
    await tx.delete(exerciseMuscle).where(eq(exerciseMuscle.exerciseId, id));
    const entries = [
      ...input.primaryMuscles.map((muscleId) => ({ muscleId, role: 'primary' as const })),
      ...input.secondaryMuscles.map((muscleId) => ({ muscleId, role: 'secondary' as const })),
    ];
    if (entries.length > 0) {
      await tx
        .insert(exerciseMuscle)
        .values(entries.map((entry) => ({ exerciseId: id, ...entry })));
    }
  }
  if (input.equipment !== undefined) {
    await tx.delete(exerciseEquipment).where(eq(exerciseEquipment.exerciseId, id));
    if (input.equipment.length > 0) {
      await tx
        .insert(exerciseEquipment)
        .values(input.equipment.map((equipmentId) => ({ exerciseId: id, equipmentId })));
    }
  }
}

export async function countOwnExercises(tx: Transaction, userId: string): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(exercise)
    .where(and(eq(exercise.ownerId, userId), isNull(exercise.deletedAt)));
  return row?.n ?? 0;
}

/** Eigene Übung (owner = Nutzer) oder gemeinsame Übung eines Admins (owner = null). */
export async function createExercise(
  tx: Transaction,
  input: ExerciseCreate,
  owner: { ownerId: string; source: 'user' } | { ownerId: null; source: 'admin' },
): Promise<string> {
  const [row] = await tx
    .insert(exercise)
    .values({
      ownerId: owner.ownerId,
      source: owner.source,
      exerciseType: input.exerciseType,
      categoryId: input.categoryId,
    })
    .returning({ id: exercise.id });
  if (row === undefined) throw new Error('Übung nicht angelegt');
  await writeContent(tx, row.id, input);
  return row.id;
}

/**
 * Ändert eine Übung. own: nur eigene des Nutzers. global: nur gemeinsame
 * (Admin, RLS prüft die Rolle zusätzlich). Gibt false zurück, wenn es die
 * Übung für diesen Nutzer nicht gibt.
 */
export async function updateExercise(
  tx: Transaction,
  id: string,
  input: AdminExerciseUpdate,
  target: { kind: 'own'; userId: string } | { kind: 'global' },
): Promise<boolean> {
  const { status, exerciseType, categoryId, ...content } = input;
  const contentChanged =
    exerciseType !== undefined || categoryId !== undefined || Object.keys(content).length > 0;
  const global = target.kind === 'global';

  const [row] = await tx
    .update(exercise)
    .set({
      updatedAt: sql`now()`,
      ...(exerciseType === undefined
        ? {}
        : { exerciseType, ...(global ? { exerciseTypeManual: true } : {}) }),
      ...(categoryId === undefined ? {} : { categoryId }),
      ...(status !== undefined && global ? { status } : {}),
      ...(contentChanged && global ? { adminEditedAt: sql`now()` } : {}),
    })
    .where(
      and(
        eq(exercise.id, id),
        isNull(exercise.deletedAt),
        global ? isNull(exercise.ownerId) : eq(exercise.ownerId, target.userId),
      ),
    )
    .returning({ id: exercise.id });
  if (row === undefined) return false;
  await writeContent(tx, id, content);
  return true;
}

/**
 * Eigene Übungen werden nur als gelöscht markiert: Workouts und Routinen
 * verweisen weiter auf die ID, Sync-Clients erfahren so vom Löschen.
 */
export async function deleteOwnExercise(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<boolean> {
  const rows = await tx
    .update(exercise)
    .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(exercise.id, id), eq(exercise.ownerId, userId), isNull(exercise.deletedAt)))
    .returning({ id: exercise.id });
  return rows.length > 0;
}

export async function loadMasterData(tx: Transaction): Promise<MasterData> {
  const [muscleGroups, muscles, gear, categories] = [
    await tx
      .select({ id: muscleGroup.id, key: muscleGroup.key, name: muscleGroup.nameDe })
      .from(muscleGroup)
      .orderBy(asc(muscleGroup.position), asc(muscleGroup.id)),
    await tx
      .select({
        id: muscle.id,
        name: muscle.nameDe,
        nameLatin: muscle.nameLatin,
        isFront: muscle.isFront,
        groupId: muscle.groupId,
      })
      .from(muscle)
      .orderBy(asc(muscle.nameDe)),
    await tx
      .select({ id: equipment.id, name: equipment.nameDe })
      .from(equipment)
      .orderBy(asc(equipment.nameDe)),
    await tx
      .select({ id: exerciseCategory.id, name: exerciseCategory.nameDe })
      .from(exerciseCategory)
      .orderBy(asc(exerciseCategory.nameDe)),
  ];
  const typeMetrics = await tx
    .select({
      type: exerciseTypeMetric.exerciseType,
      key: exerciseTypeMetric.metricKey,
      required: exerciseTypeMetric.required,
      valueType: metricDefinition.valueType,
      unitDimension: metricDefinition.unitDimension,
      min: metricDefinition.minValue,
      max: metricDefinition.maxValue,
    })
    .from(exerciseTypeMetric)
    .innerJoin(metricDefinition, eq(metricDefinition.key, exerciseTypeMetric.metricKey))
    .orderBy(asc(exerciseTypeMetric.exerciseType), asc(exerciseTypeMetric.position));
  const exerciseTypes = EXERCISE_TYPES.map((type) => ({
    type,
    metrics: typeMetrics
      .filter((row) => row.type === type)
      .map(({ key, required, valueType, unitDimension, min, max }) => ({
        key,
        required,
        valueType: valueType === 'integer' ? ('integer' as const) : ('decimal' as const),
        unitDimension,
        min,
        max,
      })),
  }));
  return { muscleGroups, muscles, equipment: gear, categories, exerciseTypes };
}

export interface ExerciseLabel {
  name: string;
  exerciseType: ExerciseSummary['exerciseType'];
  thumbnail: string | null;
}

/**
 * Name, Typ und Vorschaubild für Übungen in Routinen und Workouts. Auch
 * gelöschte eigene Übungen, damit alte Workouts lesbar bleiben.
 */
export async function exerciseLabels(
  tx: Transaction,
  ids: readonly string[],
): Promise<Map<string, ExerciseLabel>> {
  const unique = [...new Set(ids)];
  const labels = new Map<string, ExerciseLabel>();
  if (unique.length === 0) return labels;
  const rows = await baseSelect(tx).where(inArray(exercise.id, unique));
  const relations = await loadRelations(tx, unique);
  for (const row of rows) {
    labels.set(row.id, {
      name: row.name,
      exerciseType: row.exerciseType as ExerciseSummary['exerciseType'],
      thumbnail: relations.thumbnails.get(row.id) ?? null,
    });
  }
  // Eigene Übungen anderer in sichtbaren Workouts und Routinen (Community,
  // Trainer): nur Name und Typ, ohne Bild.
  const missing = unique.filter((id) => !labels.has(id));
  if (missing.length > 0) {
    const shared = await tx.execute<{ id: string; name: string; exercise_type: string }>(
      sql`select id, name, exercise_type from app.shared_exercise_labels(${`{${missing.join(',')}}`}::uuid[])`,
    );
    for (const row of shared.rows) {
      labels.set(row.id, {
        name: row.name,
        exerciseType: row.exercise_type as ExerciseSummary['exerciseType'],
        thumbnail: null,
      });
    }
  }
  return labels;
}

/**
 * Typ fremder Übungen, die in eigenen Routinen oder Workouts stecken (Übung des
 * Trainers, ausgeblendete Katalog-Übung). Die Zeilen selbst bleiben für die RLS
 * unsichtbar: nicht in der Übungsliste, nicht änderbar.
 *
 * Auch gelöschte Zeilen zählen (app.own_exercise_types), damit sich der Verlauf
 * nach einer Änderung weiter speichern lässt. canAccessExercise zählt dagegen nur
 * lebende Zeilen: Steckt die Übung in nichts mehr, endet ihre Statistik mit 404.
 */
export async function ownExerciseTypes(
  tx: Transaction,
  ids: readonly string[],
): Promise<{ id: string; exerciseType: string }[]> {
  if (ids.length === 0) return [];
  const result = await tx.execute<{ id: string; exercise_type: string }>(
    sql`select id, exercise_type from app.own_exercise_types(${`{${ids.join(',')}}`}::uuid[])`,
  );
  return result.rows.map((row) => ({ id: row.id, exerciseType: row.exercise_type }));
}

/**
 * Darf userId eine Übung per ID ansprechen? Ja, wenn die RLS sie zeigt (eigene,
 * gemeinsame) oder sie in eigenen Daten oder denen eines Kunden steckt. Name und
 * Typ aus exerciseLabels() reichen dafür nicht: Die gibt es für jedes sichtbare
 * Workout, auch von Fremden.
 */
export async function canAccessExercise(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<boolean> {
  // Die Community-Policy zeigt auch fremde Zeilen, daher die Bedingung auf user_id.
  const mine = sql`deleted_at is null
    and (user_id = ${userId}::uuid or app.is_active_trainer_of(user_id))`;
  const found = await tx.execute(sql`
    select 1 from exercise where id = ${id}::uuid
    union all select 1 from workout_exercise where exercise_id = ${id}::uuid and ${mine}
    union all select 1 from routine_exercise where exercise_id = ${id}::uuid and ${mine}
    limit 1`);
  return found.rows.length > 0;
}

/** Favorit setzen oder entfernen. false, wenn die Übung nicht sichtbar ist. */
export async function setFavorite(
  tx: Transaction,
  userId: string,
  id: string,
  on: boolean,
): Promise<boolean> {
  const [visible] = await tx
    .select({ id: exercise.id })
    .from(exercise)
    .where(and(eq(exercise.id, id), isNull(exercise.deletedAt)));
  if (visible === undefined) return false;
  if (on) {
    await tx.insert(exerciseFavorite).values({ userId, exerciseId: id }).onConflictDoNothing();
  } else {
    await tx
      .delete(exerciseFavorite)
      .where(and(eq(exerciseFavorite.userId, userId), eq(exerciseFavorite.exerciseId, id)));
  }
  return true;
}
