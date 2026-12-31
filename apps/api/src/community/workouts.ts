/**
 * Feed, Workouts anderer, Likes und Kommentare (#96). Welche Workouts
 * sichtbar sind, entscheidet die RLS (app.can_see_workout). Notizen,
 * Pausen und Werte vom letzten Mal bleiben in der Community weg.
 */
import type { Comment, CommunityWorkout, FeedItem, Filtered, Visibility } from '@gt/contracts';
import { RECORD_TYPES } from '@gt/contracts';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import {
  follow,
  personalRecord,
  workout,
  workoutComment,
  workoutExercise,
  workoutLike,
  workoutSet,
} from '../db/schema/index.ts';
import { exerciseLabels } from '../exercises/repository.ts';
import { lockSync } from '../training/sync-lock.ts';
import { getWorkout, summarizeWorkouts } from '../training/workouts.ts';
import { people, personOf } from './people.ts';
import { censored, isOffensive } from './wortfilter.ts';

type WorkoutRow = typeof workout.$inferSelect;

/** Abgeschlossenes Workout, soweit sichtbar. */
async function visibleWorkout(tx: Transaction, id: string): Promise<WorkoutRow | null> {
  const [row] = await tx
    .select()
    .from(workout)
    .where(and(eq(workout.id, id), isNotNull(workout.endedAt), isNull(workout.deletedAt)));
  return row ?? null;
}

/** Likes, eigenes Like und Kommentare zu mehreren Workouts. */
async function interactions(tx: Transaction, me: string, ids: readonly string[]) {
  if (ids.length === 0)
    return new Map<string, { likes: number; likedByMe: boolean; comments: number }>();
  const likes = await tx
    .select({
      workoutId: workoutLike.workoutId,
      n: sql<string>`count(*)`,
      mine: sql<boolean>`bool_or(${workoutLike.userId} = ${me})`,
    })
    .from(workoutLike)
    .where(inArray(workoutLike.workoutId, [...ids]))
    .groupBy(workoutLike.workoutId);
  const comments = await tx
    .select({ workoutId: workoutComment.workoutId, n: sql<string>`count(*)` })
    .from(workoutComment)
    .where(
      and(
        inArray(workoutComment.workoutId, [...ids]),
        eq(workoutComment.moderationStatus, 'visible'),
      ),
    )
    .groupBy(workoutComment.workoutId);
  return new Map(
    ids.map((id) => {
      const like = likes.find((entry) => entry.workoutId === id);
      return [
        id,
        {
          likes: Number(like?.n ?? 0),
          likedByMe: like?.mine === true,
          comments: Number(comments.find((entry) => entry.workoutId === id)?.n ?? 0),
        },
      ];
    }),
  );
}

/**
 * Wichtigster Rekord je Workout: schwerstes Gewicht vor 1RM, Wiederholungen,
 * Satz- und Workout-Volumen. Die RLS zeigt Rekorde nur sichtbarer Workouts.
 */
async function topRecords(tx: Transaction, ids: readonly string[]) {
  const result = new Map<string, FeedItem['topRecord']>();
  if (ids.length === 0) return result;
  const rows = await tx
    .select({
      workoutId: personalRecord.workoutId,
      exerciseId: personalRecord.exerciseId,
      type: personalRecord.type,
      value: personalRecord.value,
      weightKg: workoutSet.weightKg,
      reps: workoutSet.reps,
    })
    .from(personalRecord)
    .leftJoin(workoutSet, eq(workoutSet.id, personalRecord.workoutSetId))
    .where(and(inArray(personalRecord.workoutId, [...ids]), isNull(personalRecord.deletedAt)));
  const rank = (type: string) => RECORD_TYPES.indexOf(type as (typeof RECORD_TYPES)[number]);
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.workoutId === null) continue;
    const current = best.get(row.workoutId);
    if (current === undefined || rank(row.type) < rank(current.type)) best.set(row.workoutId, row);
  }
  const labels = await exerciseLabels(
    tx,
    [...best.values()].map((row) => row.exerciseId),
  );
  for (const [workoutId, row] of best) {
    result.set(workoutId, {
      exerciseId: row.exerciseId,
      exerciseName: censored(labels.get(row.exerciseId)?.name ?? ''),
      type: row.type,
      value: row.value,
      weightKg: row.weightKg === null ? null : Number(row.weightKg),
      reps: row.reps === null ? null : Number(row.reps),
    });
  }
  return result;
}

/** Je eigenem Workout, was andere nur als *** sehen. Ohne Treffer kein Eintrag. */
async function filteredParts(tx: Transaction, rows: readonly WorkoutRow[]) {
  const result = new Map<string, Filtered>();
  if (rows.length === 0) return result;
  const exercises = await tx
    .select({ workoutId: workoutExercise.workoutId, exerciseId: workoutExercise.exerciseId })
    .from(workoutExercise)
    .where(
      and(
        inArray(
          workoutExercise.workoutId,
          rows.map((row) => row.id),
        ),
        isNull(workoutExercise.deletedAt),
      ),
    )
    .orderBy(asc(workoutExercise.position));
  const labels = await exerciseLabels(
    tx,
    exercises.map((entry) => entry.exerciseId),
  );
  for (const row of rows) {
    const title = isOffensive(row.name);
    const exerciseIds = [
      ...new Set(
        exercises
          .filter((entry) => entry.workoutId === row.id)
          .map((entry) => entry.exerciseId)
          .filter((id) => isOffensive(labels.get(id)?.name ?? '')),
      ),
    ];
    if (title || exerciseIds.length > 0) result.set(row.id, { title, exerciseIds });
  }
  return result;
}

/** Wie filteredParts für ein eigenes Workout, undefined ohne Treffer. */
export async function filteredOfOwn(
  tx: Transaction,
  me: string,
  id: string,
): Promise<Filtered | undefined> {
  const rows = await tx
    .select()
    .from(workout)
    .where(and(eq(workout.id, id), eq(workout.userId, me)));
  return (await filteredParts(tx, rows)).get(id);
}

async function toFeedItems(tx: Transaction, me: string, rows: WorkoutRow[]): Promise<FeedItem[]> {
  const summaries = await summarizeWorkouts(tx, rows);
  const known = await people(
    tx,
    rows.map((row) => row.userId),
  );
  const counts = await interactions(
    tx,
    me,
    rows.map((row) => row.id),
  );
  const records = await topRecords(
    tx,
    rows.map((row) => row.id),
  );
  const filtered = await filteredParts(
    tx,
    rows.filter((row) => row.userId === me),
  );
  return rows.map((row, index) => {
    const summary = summaries[index];
    if (summary === undefined) throw new Error('Zusammenfassung fehlt');
    // Felder einzeln, damit Neues im eigenen Verlauf nicht unbemerkt in die Community rutscht.
    return {
      id: summary.id,
      // Titel und Übungsnamen speichert der Sync ungeprüft, gefiltert wird hier.
      name: censored(summary.name),
      startedAt: summary.startedAt,
      endedAt: summary.endedAt,
      exerciseNames: summary.exerciseNames.map(censored),
      exerciseCount: summary.exerciseCount,
      completedSets: summary.completedSets,
      volumeKg: summary.volumeKg,
      recordCount: summary.recordCount,
      author: personOf(known, row.userId),
      visibility: row.visibility,
      topRecord: records.get(row.id) ?? null,
      ...(counts.get(row.id) ?? { likes: 0, likedByMe: false, comments: 0 }),
      ...(filtered.has(row.id) ? { filtered: filtered.get(row.id) } : {}),
    };
  });
}

/** Eigene Workouts und die der Gefolgten, neueste zuerst. Die RLS filtert nach Sichtbarkeit. */
export async function feed(
  tx: Transaction,
  me: string,
  query: { before?: string | undefined; limit: number },
): Promise<FeedItem[]> {
  const followed = tx
    .select({ id: follow.followeeId })
    .from(follow)
    .where(and(eq(follow.followerId, me), eq(follow.status, 'accepted')));
  const rows = await tx
    .select()
    .from(workout)
    .where(
      and(
        or(eq(workout.userId, me), inArray(workout.userId, followed)),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        query.before === undefined ? undefined : lt(workout.startedAt, new Date(query.before)),
      ),
    )
    .orderBy(desc(workout.startedAt), desc(workout.id))
    .limit(query.limit);
  return toFeedItems(tx, me, rows);
}

/** Sichtbare Workouts einer Person, neueste zuerst (Profil). */
export async function workoutsOf(
  tx: Transaction,
  me: string,
  userId: string,
  query: { before?: string | undefined; limit: number },
): Promise<FeedItem[]> {
  const rows = await tx
    .select()
    .from(workout)
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        query.before === undefined ? undefined : lt(workout.startedAt, new Date(query.before)),
      ),
    )
    .orderBy(desc(workout.startedAt), desc(workout.id))
    .limit(query.limit);
  return toFeedItems(tx, me, rows);
}

/** Ein Workout in der Community, eigenes oder sichtbares fremdes. */
export async function communityWorkout(
  tx: Transaction,
  me: string,
  id: string,
): Promise<CommunityWorkout | null> {
  const row = await visibleWorkout(tx, id);
  if (row === null) return null;
  const detail = await getWorkout(tx, row.userId, id);
  if (detail === null) return null;
  const [item] = await toFeedItems(tx, me, [row]);
  if (item === undefined) return null;
  return {
    ...item,
    // Ohne Notizen (können Gesundheitsdaten enthalten), Pausen und Werte vom letzten Mal.
    exercises: detail.exercises.map((exercise) => ({
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      name: censored(exercise.name),
      exerciseType: exercise.exerciseType,
      thumbnail: exercise.thumbnail,
      supersetGroup: exercise.supersetGroup,
      sets: exercise.sets,
    })),
    records: detail.records,
  };
}

/** Sichtbarkeit eines eigenen Workouts ändern. false, wenn es nicht existiert. */
export async function setVisibility(
  tx: Transaction,
  me: string,
  id: string,
  visibility: Visibility,
): Promise<boolean> {
  await lockSync(tx, me);
  const updated = await tx
    .update(workout)
    .set({ visibility })
    .where(and(eq(workout.id, id), eq(workout.userId, me), isNull(workout.deletedAt)))
    .returning({ id: workout.id });
  return updated.length > 0;
}

// --- Likes --------------------------------------------------------------------

/** Like setzen (idempotent). false, wenn das Workout nicht sichtbar ist. */
export async function like(tx: Transaction, me: string, workoutId: string): Promise<boolean> {
  if ((await visibleWorkout(tx, workoutId)) === null) return false;
  await tx.insert(workoutLike).values({ workoutId, userId: me }).onConflictDoNothing();
  return true;
}

export async function unlike(tx: Transaction, me: string, workoutId: string): Promise<void> {
  await tx
    .delete(workoutLike)
    .where(and(eq(workoutLike.workoutId, workoutId), eq(workoutLike.userId, me)));
}

// --- Kommentare ---------------------------------------------------------------

/** Kommentare zu einem sichtbaren Workout, älteste zuerst. null, wenn nicht sichtbar. */
export async function comments(
  tx: Transaction,
  me: string,
  workoutId: string,
): Promise<Comment[] | null> {
  const row = await visibleWorkout(tx, workoutId);
  if (row === null) return null;
  // Ausgeblendete sieht nur noch der Autor. Die RLS zeigt sie auch dem Eigentümer
  // des Workouts (zum Löschen) und Admins (Moderation), hier nicht.
  const list = (
    await tx
      .select()
      .from(workoutComment)
      .where(eq(workoutComment.workoutId, workoutId))
      .orderBy(asc(workoutComment.createdAt), asc(workoutComment.id))
  ).filter((entry) => entry.moderationStatus === 'visible' || entry.authorId === me);
  const known = await people(
    tx,
    list.map((entry) => entry.authorId),
  );
  return list.map((entry) => ({
    id: entry.id,
    workoutId: entry.workoutId,
    author: personOf(known, entry.authorId),
    body: entry.body,
    createdAt: entry.createdAt.toISOString(),
    canDelete: entry.authorId === me || row.userId === me,
    hidden: entry.moderationStatus === 'hidden',
  }));
}

/**
 * Kommentar schreiben. null, wenn das Workout nicht sichtbar ist, 'rejected',
 * wenn der Wortfilter anschlägt. Er läuft nach allen billigeren Prüfungen.
 */
export async function addComment(
  tx: Transaction,
  me: string,
  workoutId: string,
  body: string,
): Promise<Comment | 'rejected' | null> {
  if ((await visibleWorkout(tx, workoutId)) === null) return null;
  if (isOffensive(body)) return 'rejected';
  const [created] = await tx
    .insert(workoutComment)
    .values({ workoutId, authorId: me, body })
    .returning({ id: workoutComment.id });
  const list = await comments(tx, me, workoutId);
  return list?.find((entry) => entry.id === created?.id) ?? null;
}

/** Löschen dürfen Autor, Eigentümer des Workouts und Admins (RLS). */
export async function deleteComment(tx: Transaction, id: string): Promise<boolean> {
  const deleted = await tx
    .delete(workoutComment)
    .where(eq(workoutComment.id, id))
    .returning({ id: workoutComment.id });
  return deleted.length > 0;
}
