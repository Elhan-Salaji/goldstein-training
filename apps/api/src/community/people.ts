/**
 * Profile, Folgen und Blockieren (#96). Sichtbarkeit und erlaubte Änderungen
 * prüft die Datenbank (RLS, Trigger in 0015 und 0025): Blockieren beendet
 * Follows in beide Richtungen, bei öffentlichem Profil ist Folgen sofort
 * angenommen, sonst eine Anfrage.
 */
import type { FollowRequest, Person, Profile, ProfileInput } from '@gt/contracts';
import { and, count, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { block, follow, profile, workout } from '../db/schema/index.ts';

/**
 * Eigene und in der Community sichtbare Workouts. Die RLS zeigt Trainern auch
 * private ihrer Kunden, die gehören nur in die Trainer-Routen.
 */
export const inCommunity = (me: string) =>
  or(
    eq(workout.userId, me),
    sql`app.can_see_workout(${workout.userId}, ${workout.visibility}::text)`,
  );

/** Ohne sichtbares Profil (gelöscht, blockiert) bleibt nur die ID. */
export const unknownPerson = (userId: string): Person => ({
  userId,
  username: '',
  displayName: 'Unbekannt',
});

/** Namen zu IDs, soweit die Profile sichtbar sind. */
export async function people(
  tx: Transaction,
  ids: readonly string[],
): Promise<Map<string, Person>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Map();
  const rows = await tx
    .select({
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
    })
    .from(profile)
    .where(inArray(profile.userId, wanted));
  return new Map(rows.map((row) => [row.userId, row]));
}

export const personOf = (known: Map<string, Person>, userId: string): Person =>
  known.get(userId) ?? unknownPerson(userId);

export async function hasProfile(tx: Transaction, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ userId: profile.userId })
    .from(profile)
    .where(eq(profile.userId, userId));
  return row !== undefined;
}

/** Profil mit Zahlen und Beziehung aus Sicht von me, null wenn nicht sichtbar. */
export async function getProfile(
  tx: Transaction,
  me: string,
  userId: string,
): Promise<Profile | null> {
  const [row] = await tx.select().from(profile).where(eq(profile.userId, userId));
  if (row === undefined) return null;
  const counts = await tx.execute<{ followers: string; following: string }>(
    sql`select followers, following from app.follow_counts(${userId}::uuid)`,
  );
  const follows = await tx
    .select()
    .from(follow)
    .where(
      or(
        and(eq(follow.followerId, me), eq(follow.followeeId, userId)),
        and(eq(follow.followerId, userId), eq(follow.followeeId, me)),
      ),
    );
  const state = (from: string, to: string) =>
    follows.find((entry) => entry.followerId === from && entry.followeeId === to)?.status ?? 'none';
  // Nur, was der Betrachter in der Community sieht.
  const [visible] = await tx
    .select({ n: count() })
    .from(workout)
    .where(
      and(
        eq(workout.userId, userId),
        inCommunity(me),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
      ),
    );
  const [blocked] = await tx
    .select({ id: block.blockedId })
    .from(block)
    .where(and(eq(block.blockerId, me), eq(block.blockedId, userId)));
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    bio: row.bio,
    privacy: row.privacy,
    workouts: visible?.n ?? 0,
    followers: Number(counts.rows[0]?.followers ?? 0),
    following: Number(counts.rows[0]?.following ?? 0),
    relation: {
      self: userId === me,
      following: state(me, userId),
      followsMe: state(userId, me),
      blocked: blocked !== undefined,
    },
  };
}

/** Anlegen oder ändern. Ein vergebener Nutzername wirft 23505 (profil_name_eindeutig). */
export async function saveProfile(tx: Transaction, me: string, input: ProfileInput): Promise<void> {
  const values = {
    username: input.username,
    displayName: input.displayName,
    bio: input.bio,
    privacy: input.privacy,
  };
  await tx
    .insert(profile)
    .values({ userId: me, ...values })
    .onConflictDoUpdate({ target: profile.userId, set: { ...values, updatedAt: sql`now()` } });
}

/** Nach Nutzername (Anfang) oder Anzeigename (enthalten). Blockierte blendet die RLS aus. */
export async function searchProfiles(tx: Transaction, me: string, q: string): Promise<Person[]> {
  const pattern = q.replace(/[\\%_]/g, (char) => `\\${char}`);
  return tx
    .select({
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
    })
    .from(profile)
    .where(
      and(
        sql`${profile.userId} <> ${me}`,
        or(ilike(profile.username, `${pattern}%`), ilike(profile.displayName, `%${pattern}%`)),
      ),
    )
    .orderBy(profile.username)
    .limit(20);
}

// --- Folgen -------------------------------------------------------------------

export type FollowResult = { status: 'pending' | 'accepted' } | { missing: true };

/** Folgen oder Anfrage stellen. Ohne sichtbares Profil des Gegenübers missing. */
export async function followUser(
  tx: Transaction,
  me: string,
  userId: string,
): Promise<FollowResult> {
  if (userId === me || !(await hasProfile(tx, userId))) return { missing: true };
  await tx.insert(follow).values({ followerId: me, followeeId: userId }).onConflictDoNothing();
  const [row] = await tx
    .select({ status: follow.status })
    .from(follow)
    .where(and(eq(follow.followerId, me), eq(follow.followeeId, userId)));
  return row === undefined ? { missing: true } : { status: row.status };
}

/** Nicht mehr folgen oder Anfrage zurückziehen. */
export async function unfollowUser(tx: Transaction, me: string, userId: string): Promise<void> {
  await tx.delete(follow).where(and(eq(follow.followerId, me), eq(follow.followeeId, userId)));
}

export async function followRequests(tx: Transaction, me: string): Promise<FollowRequest[]> {
  const rows = await tx
    .select({ followerId: follow.followerId, createdAt: follow.createdAt })
    .from(follow)
    .where(and(eq(follow.followeeId, me), eq(follow.status, 'pending')))
    .orderBy(follow.createdAt);
  const known = await people(
    tx,
    rows.map((row) => row.followerId),
  );
  return rows.map((row) => ({
    ...personOf(known, row.followerId),
    requestedAt: row.createdAt.toISOString(),
  }));
}

/** Angenommene Follower, neueste zuerst. */
export async function followers(tx: Transaction, me: string): Promise<Person[]> {
  const rows = await tx
    .select({ followerId: follow.followerId })
    .from(follow)
    .where(and(eq(follow.followeeId, me), eq(follow.status, 'accepted')))
    .orderBy(sql`${follow.createdAt} desc`);
  const known = await people(
    tx,
    rows.map((row) => row.followerId),
  );
  return rows.map((row) => personOf(known, row.followerId));
}

/** Offene Anfrage annehmen. false, wenn es keine gibt. */
export async function acceptFollower(
  tx: Transaction,
  me: string,
  followerId: string,
): Promise<boolean> {
  const updated = await tx
    .update(follow)
    .set({ status: 'accepted' })
    .where(
      and(
        eq(follow.followerId, followerId),
        eq(follow.followeeId, me),
        eq(follow.status, 'pending'),
      ),
    )
    .returning({ id: follow.followerId });
  return updated.length > 0;
}

/** Anfrage ablehnen oder Follower entfernen. */
export async function removeFollower(
  tx: Transaction,
  me: string,
  followerId: string,
): Promise<void> {
  await tx.delete(follow).where(and(eq(follow.followerId, followerId), eq(follow.followeeId, me)));
}

// --- Blockieren ---------------------------------------------------------------

/** Unbekannte IDs werfen 23503 (Fremdschlüssel). */
export async function blockUser(tx: Transaction, me: string, userId: string): Promise<void> {
  await tx.insert(block).values({ blockerId: me, blockedId: userId }).onConflictDoNothing();
}

export async function unblockUser(tx: Transaction, me: string, userId: string): Promise<void> {
  await tx.delete(block).where(and(eq(block.blockerId, me), eq(block.blockedId, userId)));
}

export async function blockedPeople(tx: Transaction): Promise<Person[]> {
  const result = await tx.execute<{
    user_id: string;
    username: string | null;
    display_name: string | null;
  }>(sql`select user_id, username, display_name from app.blocked_people()`);
  return result.rows.map((row) =>
    row.username === null || row.display_name === null
      ? unknownPerson(row.user_id)
      : { userId: row.user_id, username: row.username, displayName: row.display_name },
  );
}
