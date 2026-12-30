/**
 * Melden und Moderation (#96). Melden darf jeder Angemeldete, was er sehen
 * kann. Admins (Rolle admin, Zwei-Faktor) weisen Meldungen ab, blenden
 * Kommentare aus oder sperren Konten. Jede Entscheidung steht im Audit-Log.
 */
import type { Ban, Report, ReportInput } from '@gt/contracts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import {
  auditLog,
  profile,
  report,
  user,
  userBan,
  workout,
  workoutComment,
} from '../db/schema/index.ts';
import type { Contact, DecisionFacts } from './notices.ts';
import { people, personOf } from './people.ts';

const audit = (
  tx: Transaction,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  meta: Record<string, unknown> = {},
) => tx.insert(auditLog).values({ actorId, action, targetType, targetId, meta });

/** Wem gehört das Gemeldete? null, wenn der Meldende es nicht sehen kann. */
async function ownerOf(tx: Transaction, input: ReportInput): Promise<string | null> {
  if (input.targetType === 'workout') {
    const [row] = await tx
      .select({ owner: workout.userId })
      .from(workout)
      .where(eq(workout.id, input.targetId));
    return row?.owner ?? null;
  }
  if (input.targetType === 'comment') {
    const [row] = await tx
      .select({ owner: workoutComment.authorId })
      .from(workoutComment)
      .where(eq(workoutComment.id, input.targetId));
    return row?.owner ?? null;
  }
  const [row] = await tx
    .select({ owner: profile.userId })
    .from(profile)
    .where(eq(profile.userId, input.targetId));
  return row?.owner ?? null;
}

export type ReportResult =
  /** createdAt nur bei einer neuen Meldung, nicht bei einer schon offenen. */
  { id: string; createdAt?: Date } | { missing: true } | { own: true };

/** Meldung anlegen. Eine offene Meldung desselben Nutzers zum selben Ziel reicht. */
export async function createReport(
  tx: Transaction,
  me: string,
  input: ReportInput,
): Promise<ReportResult> {
  const owner = await ownerOf(tx, input);
  if (owner === null) return { missing: true };
  if (owner === me) return { own: true };
  const [open] = await tx
    .select({ id: report.id })
    .from(report)
    .where(
      and(
        eq(report.reporterId, me),
        eq(report.targetType, input.targetType),
        eq(report.targetId, input.targetId),
        eq(report.status, 'open'),
      ),
    );
  if (open !== undefined) return open;
  const [created] = await tx
    .insert(report)
    .values({
      reporterId: me,
      targetType: input.targetType,
      targetId: input.targetId,
      targetUserId: owner,
      reason: input.reason,
    })
    .returning({ id: report.id, createdAt: report.createdAt });
  if (created === undefined) throw new Error('Meldung nicht gespeichert');
  return created;
}

/** Alles, was an einem Profil gemeldet werden kann. Ungefiltert, damit Admins urteilen können. */
async function profileTexts(tx: Transaction, userIds: string[]) {
  return userIds.length === 0
    ? []
    : tx
        .select({
          userId: profile.userId,
          username: profile.username,
          displayName: profile.displayName,
          bio: profile.bio,
        })
        .from(profile)
        .where(inArray(profile.userId, userIds));
}

/** Vorschau fürs Admin-Panel, soweit die RLS sie zeigt. */
async function previews(tx: Transaction, rows: (typeof report.$inferSelect)[]) {
  const ids = (type: string) =>
    rows.filter((row) => row.targetType === type).map((row) => row.targetId);
  const commentIds = ids('comment');
  const workoutIds = ids('workout');
  const commentRows =
    commentIds.length === 0
      ? []
      : await tx
          .select({ id: workoutComment.id, body: workoutComment.body })
          .from(workoutComment)
          .where(inArray(workoutComment.id, commentIds));
  const workoutRows =
    workoutIds.length === 0
      ? []
      : await tx
          .select({ id: workout.id, name: workout.name })
          .from(workout)
          .where(inArray(workout.id, workoutIds));
  const profileRows = await profileTexts(tx, ids('user'));
  return (row: typeof report.$inferSelect): string => {
    if (row.targetType === 'comment') {
      return commentRows.find((entry) => entry.id === row.targetId)?.body ?? '(Kommentar gelöscht)';
    }
    if (row.targetType === 'workout') {
      return (
        workoutRows.find((entry) => entry.id === row.targetId)?.name ??
        '(Workout nicht sichtbar oder gelöscht)'
      );
    }
    const found = profileRows.find((entry) => entry.userId === row.targetId);
    if (found === undefined) return '(Profil nicht sichtbar)';
    return [
      `@${found.username}`,
      `Anzeigename: ${found.displayName}`,
      `Profiltext: ${found.bio === '' ? '(leer)' : found.bio}`,
    ].join('\n');
  };
}

export async function listReports(tx: Transaction, status: Report['status']): Promise<Report[]> {
  const rows = await tx
    .select()
    .from(report)
    .where(eq(report.status, status))
    .orderBy(desc(report.createdAt))
    .limit(100);
  const targetUsers = rows.flatMap((row) => (row.targetUserId === null ? [] : [row.targetUserId]));
  const known = await people(tx, [...rows.map((row) => row.reporterId), ...targetUsers]);
  const banned =
    targetUsers.length === 0
      ? []
      : await tx
          .select({ userId: userBan.userId })
          .from(userBan)
          .where(inArray(userBan.userId, targetUsers));
  const preview = await previews(tx, rows);
  return rows.map((row) => {
    const target = row.targetUserId === null ? null : personOf(known, row.targetUserId);
    return {
      id: row.id,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      reporter: personOf(known, row.reporterId),
      targetUser: target,
      preview: preview(row),
      targetBanned: banned.some((entry) => entry.userId === row.targetUserId),
    };
  });
}

export type DecisionResult =
  { done: true; facts: DecisionFacts } | { missing: true } | { notAllowed: string };

/** Entscheidung zu einer offenen Meldung. */
export async function decideReport(
  tx: Transaction,
  admin: string,
  id: string,
  decision: 'dismiss' | 'hide' | 'ban',
  reason = '',
): Promise<DecisionResult> {
  const [row] = await tx.select().from(report).where(eq(report.id, id));
  if (row === undefined) return { missing: true };
  if (row.status !== 'open') return { notAllowed: 'Die Meldung ist schon bearbeitet.' };
  let commentBody: string | undefined;

  if (decision === 'hide') {
    if (row.targetType !== 'comment') {
      return { notAllowed: 'Ausblenden geht nur bei Kommentaren.' };
    }
    const [comment] = await tx
      .select({ body: workoutComment.body })
      .from(workoutComment)
      .where(eq(workoutComment.id, row.targetId));
    commentBody = comment?.body;
    await tx
      .update(workoutComment)
      .set({ moderationStatus: 'hidden' })
      .where(eq(workoutComment.id, row.targetId));
    await audit(tx, admin, 'comment.hide', 'comment', row.targetId, { report: id });
  }
  if (decision === 'ban') {
    if (row.targetUserId === null) return { notAllowed: 'Die gemeldete Person ist unbekannt.' };
    if (row.targetUserId === admin) return { notAllowed: 'Du kannst dich nicht selbst sperren.' };
    await tx
      .insert(userBan)
      // Die Begründung des Admins, nicht der Text der Meldung: Sie geht an die Person (#115).
      .values({ userId: row.targetUserId, bannedBy: admin, reason })
      .onConflictDoNothing();
    await audit(tx, admin, 'user.ban', 'user', row.targetUserId, { report: id });
  }
  await tx
    .update(report)
    .set({
      status: decision === 'dismiss' ? 'dismissed' : 'resolved',
      handledBy: admin,
      handledAt: new Date(),
    })
    .where(eq(report.id, id));
  await audit(tx, admin, `report.${decision}`, 'report', id);

  const ids = [row.reporterId, row.targetUserId].filter((value) => value !== null);
  const contacts = new Map<string, Contact>(
    (
      await tx
        .select({ id: user.id, name: user.name, email: user.email })
        .from(user)
        .where(inArray(user.id, ids))
    ).map((found) => [found.id, { name: found.name, email: found.email }]),
  );
  return {
    done: true,
    facts: {
      decision,
      reason,
      targetType: row.targetType,
      reportedAt: row.createdAt,
      // Hat der Admin selbst gemeldet, handelt die Moderation von Amts wegen.
      ownInitiative: row.reporterId === admin,
      reporter: contacts.get(row.reporterId) ?? null,
      affected:
        decision === 'dismiss' || row.targetUserId === null
          ? null
          : (contacts.get(row.targetUserId) ?? null),
      ...(commentBody === undefined ? {} : { commentBody }),
    },
  };
}

export async function listBans(tx: Transaction): Promise<Ban[]> {
  const rows = await tx.select().from(userBan).orderBy(desc(userBan.createdAt));
  const known = await people(
    tx,
    rows.map((row) => row.userId),
  );
  return rows.map((row) => ({
    user: personOf(known, row.userId),
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** Sperre aufheben. false, wenn es keine gab. */
export async function unban(tx: Transaction, admin: string, userId: string): Promise<boolean> {
  const deleted = await tx
    .delete(userBan)
    .where(eq(userBan.userId, userId))
    .returning({ id: userBan.userId });
  if (deleted.length === 0) return false;
  await audit(tx, admin, 'user.unban', 'user', userId);
  return true;
}
