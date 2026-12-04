/**
 * Trainer und Kunden (#93). Wer was sehen darf, entscheidet die Datenbank
 * (app.is_active_trainer_of, RLS). Hier stehen Anfrage, Annehmen, Beenden,
 * Zuweisen und Feedback.
 */
import { TRAINER_SHARING_CONSENT, type Feedback, type TrainerLink } from '@gt/contracts';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { auditLog, consent, trainerClientLink, trainerFeedback, user } from '../db/schema/index.ts';

type LinkRow = typeof trainerClientLink.$inferSelect;

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

export const audit = (
  tx: Transaction,
  actorId: string,
  action: string,
  targetId: string,
  meta: Record<string, unknown> = {},
) => tx.insert(auditLog).values({ actorId, action, targetType: 'trainer_link', targetId, meta });

async function toLink(tx: Transaction, me: string, row: LinkRow): Promise<TrainerLink> {
  const role = row.trainerId === me ? 'trainer' : 'client';
  const partnerId = role === 'trainer' ? row.clientId : row.trainerId;
  // Name und E-Mail sieht die Rolle api nur bei offener oder aktiver Verbindung (RLS).
  const [partner] = await tx
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, partnerId));
  return {
    id: row.id,
    status: row.status,
    role,
    partner: partner ?? null,
    requestedAt: row.requestedAt.toISOString(),
    decidedAt: iso(row.decidedAt),
    endedAt: iso(row.endedAt),
  };
}

export async function listLinks(tx: Transaction, me: string): Promise<TrainerLink[]> {
  const rows = await tx
    .select()
    .from(trainerClientLink)
    .where(or(eq(trainerClientLink.trainerId, me), eq(trainerClientLink.clientId, me)))
    .orderBy(desc(trainerClientLink.requestedAt));
  return Promise.all(rows.map((row) => toLink(tx, me, row)));
}

export type RequestResult =
  { link: TrainerLink } | { notFound: true } | { self: true } | { exists: true };

/** Kunde fragt einen Trainer an und erteilt dabei die Freigabe. */
export async function requestTrainer(
  tx: Transaction,
  me: string,
  trainerEmail: string,
): Promise<RequestResult> {
  const found = await tx.execute<{ id: string; name: string }>(
    sql`select id, name from app.find_trainer(${trainerEmail})`,
  );
  const trainer = found.rows[0];
  if (trainer === undefined) return { notFound: true };
  if (trainer.id === me) return { self: true };
  const [open] = await tx
    .select({ id: trainerClientLink.id })
    .from(trainerClientLink)
    .where(
      and(
        eq(trainerClientLink.trainerId, trainer.id),
        eq(trainerClientLink.clientId, me),
        sql`${trainerClientLink.status} in ('requested', 'active')`,
      ),
    );
  if (open !== undefined) return { exists: true };

  const [granted] = await tx
    .insert(consent)
    .values({ userId: me, purpose: 'trainer_sharing', version: TRAINER_SHARING_CONSENT.version })
    .returning({ id: consent.id });
  if (granted === undefined) throw new Error('Einwilligung nicht gespeichert');
  const [row] = await tx
    .insert(trainerClientLink)
    .values({ trainerId: trainer.id, clientId: me, consentId: granted.id })
    .returning();
  if (row === undefined) throw new Error('Anfrage nicht gespeichert');
  await audit(tx, me, 'trainer_link.request', row.id);
  return { link: await toLink(tx, me, row) };
}

async function ownLink(tx: Transaction, me: string, id: string): Promise<LinkRow | null> {
  const [row] = await tx
    .select()
    .from(trainerClientLink)
    .where(
      and(
        eq(trainerClientLink.id, id),
        or(eq(trainerClientLink.trainerId, me), eq(trainerClientLink.clientId, me)),
      ),
    );
  return row ?? null;
}

export type ChangeResult = { link: TrainerLink } | { missing: true } | { notAllowed: true };

/** Trainer nimmt an oder lehnt ab. Nur offene Anfragen an ihn selbst. */
export async function decide(
  tx: Transaction,
  me: string,
  id: string,
  status: 'active' | 'declined',
): Promise<ChangeResult> {
  const row = await ownLink(tx, me, id);
  if (row === null) return { missing: true };
  if (row.trainerId !== me || row.status !== 'requested') return { notAllowed: true };
  const [updated] = await tx
    .update(trainerClientLink)
    .set({ status })
    .where(eq(trainerClientLink.id, id))
    .returning();
  if (updated === undefined) return { missing: true };
  await audit(tx, me, status === 'active' ? 'trainer_link.accept' : 'trainer_link.decline', id);
  return { link: await toLink(tx, me, updated) };
}

/**
 * Beenden: Kunde (auch eine offene Anfrage zurückziehen) oder Trainer. Beendet
 * der Kunde, widerruft er zugleich die Freigabe.
 */
export async function endLink(tx: Transaction, me: string, id: string): Promise<ChangeResult> {
  const row = await ownLink(tx, me, id);
  if (row === null) return { missing: true };
  const allowed = row.status === 'active' || (row.status === 'requested' && row.clientId === me);
  if (!allowed) return { notAllowed: true };
  // Die Antwort braucht die Namen noch, solange die Verbindung offen ist.
  const before = await toLink(tx, me, row);
  const [updated] = await tx
    .update(trainerClientLink)
    .set({ status: 'ended' })
    .where(eq(trainerClientLink.id, id))
    .returning();
  if (updated === undefined) return { missing: true };
  if (row.clientId === me) {
    await tx
      .update(consent)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(consent.id, row.consentId), isNull(consent.revokedAt)));
  }
  await audit(tx, me, 'trainer_link.end', id);
  return {
    link: { ...before, status: 'ended', endedAt: iso(updated.endedAt) },
  };
}

/** Darf der angemeldete Trainer die Daten dieses Kunden sehen? */
export async function isActiveClient(tx: Transaction, clientId: string): Promise<boolean> {
  const result = await tx.execute<{ ok: boolean }>(
    sql`select app.is_active_trainer_of(${clientId}::uuid) as ok`,
  );
  return result.rows[0]?.ok === true;
}

// --- Feedback -----------------------------------------------------------------

export async function addFeedback(
  tx: Transaction,
  me: string,
  clientId: string,
  workoutId: string,
  body: string,
): Promise<void> {
  await tx.insert(trainerFeedback).values({ workoutId, clientId, trainerId: me, body });
}

/** Feedback zu einem Workout, für Kunde und Trainer (RLS). */
export async function listFeedback(tx: Transaction, workoutId: string): Promise<Feedback[]> {
  const rows = await tx
    .select()
    .from(trainerFeedback)
    .where(eq(trainerFeedback.workoutId, workoutId))
    .orderBy(trainerFeedback.createdAt);
  const names = new Map<string, string>();
  for (const row of rows) {
    if (names.has(row.trainerId)) continue;
    const [trainer] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, row.trainerId));
    names.set(row.trainerId, trainer?.name ?? 'Trainer');
  }
  return rows.map((row) => ({
    id: row.id,
    workoutId: row.workoutId,
    trainerName: names.get(row.trainerId) ?? 'Trainer',
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}
