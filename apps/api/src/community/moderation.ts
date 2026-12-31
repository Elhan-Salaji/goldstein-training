/**
 * Melden und Moderation (#96). Melden darf jeder Angemeldete, was er sehen
 * kann. Admins (Rolle admin, Zwei-Faktor) weisen Meldungen ab, blenden
 * Kommentare aus oder sperren Konten. Jede Entscheidung steht im Audit-Log.
 */
import {
  MAX_REPORT_DETAILS,
  REPORT_REASONS,
  type Ban,
  type Report,
  type ReportInput,
} from '@gt/contracts';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import {
  auditLog,
  profile,
  report,
  user,
  userBan,
  workout,
  workoutComment,
  workoutExercise,
} from '../db/schema/index.ts';
import { exerciseLabels } from '../exercises/repository.ts';
import type { Contact, DecisionFacts } from './notices.ts';
import { people, personOf } from './people.ts';

export const audit = (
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
  /**
   * fresh: neu angelegt. supplemented: eine offene Meldung wurde ergänzt,
   * upgraded: dabei auf „Rechtswidriger Inhalt“ hochgestuft.
   */
  | { id: string; createdAt: Date; fresh: boolean; supplemented?: true; upgraded?: boolean }
  | { missing: true }
  | { own: true }
  | { tooLong: number };

const ILLEGAL: (typeof REPORT_REASONS)[number] = 'Rechtswidriger Inhalt';

const moment = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Berlin',
});

/**
 * Was eine zweite Meldung an der offenen ändert, undefined ohne Neues. Die
 * Begründung wird angehängt statt ersetzt, damit nichts Gemeldetes verloren
 * geht. „Rechtswidriger Inhalt“ verdrängt jeden anderen Grund, nie umgekehrt.
 */
function supplement(open: { reason: string; details: string }, input: ReportInput, now: Date) {
  const reason = input.reason === ILLEGAL ? ILLEGAL : open.reason;
  // Dieselbe Anfrage noch einmal (Doppeltipp, Wiederholung) hängt nichts an.
  const known = (value: string) => open.details === value || open.details.endsWith(`: ${value}`);
  const text = input.details !== '' && !known(input.details) ? input.details : '';
  const upgraded = reason !== open.reason;
  const milder = input.reason !== reason && !open.details.includes(`Grund: ${input.reason}`);
  let noted = milder ? `, Grund: ${input.reason}` : '';
  if (upgraded) noted = `, Grund: ${reason} (vorher: ${open.reason})`;
  if (text === '' && noted === '') return undefined;
  const note = `Nachtrag ${moment.format(now)}${noted}${text === '' ? '' : `: ${text}`}`;
  const details = open.details === '' ? note : `${open.details}\n\n${note}`;
  return { reason, details, onlyUpgrade: upgraded && text === '' };
}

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
    .select({
      id: report.id,
      createdAt: report.createdAt,
      reason: report.reason,
      details: report.details,
    })
    .from(report)
    .where(
      and(
        eq(report.reporterId, me),
        eq(report.targetType, input.targetType),
        eq(report.targetId, input.targetId),
        eq(report.status, 'open'),
      ),
    )
    // Zwei gleichzeitige Nachträge überschreiben sich sonst.
    .for('update');
  if (open !== undefined) {
    const receipt = { id: open.id, createdAt: open.createdAt, fresh: false };
    const next = supplement(open, input, new Date());
    if (next === undefined) return receipt;
    let { details } = next;
    const over = [...details].length - MAX_REPORT_DETAILS;
    if (over > 0) {
      if (!next.onlyUpgrade) return { tooLong: Math.max(0, [...input.details].length - over) };
      // Der strengere Grund zählt, auch ohne Platz für den Vermerk.
      details = open.details;
    }
    await tx.update(report).set({ reason: next.reason, details }).where(eq(report.id, open.id));
    return { ...receipt, supplemented: true, upgraded: next.reason !== open.reason };
  }
  const [created] = await tx
    .insert(report)
    .values({
      reporterId: me,
      targetType: input.targetType,
      targetId: input.targetId,
      targetUserId: owner,
      reason: input.reason,
      details: input.details,
    })
    .returning({ id: report.id, createdAt: report.createdAt });
  if (created === undefined) throw new Error('Meldung nicht gespeichert');
  return { ...created, fresh: true };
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

/** Übungsnamen im Original je Workout, soweit die RLS sie zeigt. */
async function exerciseNames(tx: Transaction, workoutIds: string[]) {
  const names = new Map<string, string[]>();
  if (workoutIds.length === 0) return names;
  const rows = await tx
    .select({ workoutId: workoutExercise.workoutId, exerciseId: workoutExercise.exerciseId })
    .from(workoutExercise)
    .where(and(inArray(workoutExercise.workoutId, workoutIds), isNull(workoutExercise.deletedAt)))
    .orderBy(asc(workoutExercise.position));
  const labels = await exerciseLabels(
    tx,
    rows.map((row) => row.exerciseId),
  );
  for (const row of rows) {
    const name = labels.get(row.exerciseId)?.name;
    if (name !== undefined) names.set(row.workoutId, [...(names.get(row.workoutId) ?? []), name]);
  }
  return names;
}

/** Titel und Übungsnamen eines Workouts. */
const workoutText = (title: string, names: readonly string[] = []) =>
  names.length === 0 ? title : `${title}\nÜbungen: ${names.join(', ')}`;

const profileText = (entry: { username: string; displayName: string; bio: string }) =>
  [
    `@${entry.username}`,
    `Anzeigename: ${entry.displayName}`,
    `Profiltext: ${entry.bio === '' ? '(leer)' : entry.bio}`,
  ].join('\n');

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
  const names = await exerciseNames(tx, workoutIds);
  return (row: typeof report.$inferSelect): string => {
    if (row.targetType === 'comment') {
      return commentRows.find((entry) => entry.id === row.targetId)?.body ?? '(Kommentar gelöscht)';
    }
    if (row.targetType === 'workout') {
      const title = workoutRows.find((entry) => entry.id === row.targetId)?.name;
      return title === undefined
        ? '(Workout nicht sichtbar oder gelöscht)'
        : workoutText(title, names.get(row.targetId));
    }
    const found = profileRows.find((entry) => entry.userId === row.targetId);
    if (found === undefined) return '(Profil nicht sichtbar)';
    return profileText(found);
  };
}

/** Der beanstandete Inhalt für die Mitteilung zur Sperre (Art. 17 DSA). */
async function reportedContent(
  tx: Transaction,
  row: typeof report.$inferSelect,
): Promise<string | undefined> {
  if (row.targetType === 'comment') {
    const [comment] = await tx
      .select({ body: workoutComment.body })
      .from(workoutComment)
      .where(eq(workoutComment.id, row.targetId));
    return comment?.body;
  }
  if (row.targetType === 'workout') {
    const [found] = await tx
      .select({ name: workout.name })
      .from(workout)
      .where(eq(workout.id, row.targetId));
    if (found === undefined) return undefined;
    return workoutText(found.name, (await exerciseNames(tx, [row.targetId])).get(row.targetId));
  }
  const [found] = await profileTexts(tx, [row.targetId]);
  return found === undefined ? undefined : profileText(found);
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
      details: row.details,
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
  const content = decision === 'ban' ? await reportedContent(tx, row) : undefined;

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
      ...(content === undefined ? {} : { content }),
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
