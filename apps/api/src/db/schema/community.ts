/**
 * Profil, Community, Rekorde und Meilensteine.
 *
 * Sichtbarkeit eines Workouts für andere (app.can_see_workout_of):
 * - public: alle Angemeldeten
 * - followers: angenommene Follower
 * - private: niemand
 * Eine Blockierung in eine der beiden Richtungen blendet immer aus.
 * Körperdaten erscheinen nie in der Community.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { currentUserId, isSignedIn } from '../rls.ts';
import { user } from './auth.ts';
import { visibility, workout, workoutSet } from './training.ts';
import { exercise } from './uebungen.ts';

const me = currentUserId;
const isAdmin = sql`app.has_role('admin')`;
const userRef = () =>
  uuid()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const unitSystem = pgEnum('unit_system', ['metric', 'imperial']);

export const profile = pgTable(
  'profile',
  {
    userId: uuid()
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    username: text().notNull(),
    displayName: text().notNull(),
    bio: text().notNull().default(''),
    avatarMediaId: uuid(),
    // Datenschutz durch Voreinstellung: privat, bis der Nutzer es ändert.
    privacy: visibility().notNull().default('private'),
    unitSystem: unitSystem().notNull().default('metric'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('profil_name_eindeutig').on(sql`lower(${table.username})`),
    check('profil_name_format', sql`username ~ '^[a-zA-Z0-9_.]{3,30}$'`),
    check('profil_bio_laenge', sql`char_length(bio) <= 500`),
    pgPolicy('profil_lesen', {
      for: 'select',
      to: 'api',
      // Namen sind für Angemeldete sichtbar (Suche, Kommentare), außer bei Blockierung.
      using: sql`user_id = ${me} or (${isSignedIn} and not app.is_blocked_between(user_id))`,
    }),
    pgPolicy('profil_eigenes', {
      for: 'all',
      to: 'api',
      using: sql`user_id = ${me}`,
      withCheck: sql`user_id = ${me}`,
    }),
  ],
).enableRLS();

export const followStatus = pgEnum('follow_status', ['pending', 'accepted']);

export const follow = pgTable(
  'follow',
  {
    followerId: userRef(),
    followeeId: userRef(),
    // Setzt ein Trigger: bei öffentlichen Profilen sofort angenommen.
    status: followStatus().notNull().default('pending'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.followeeId] }),
    index().on(table.followeeId),
    check('nicht_sich_selbst_folgen', sql`follower_id <> followee_id`),
    pgPolicy('folgen_lesen', {
      for: 'select',
      to: 'api',
      using: sql`follower_id = ${me} or followee_id = ${me}`,
    }),
    pgPolicy('folgen_anfragen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`follower_id = ${me} and not app.is_blocked_between(followee_id)`,
    }),
    pgPolicy('folgen_annehmen', {
      for: 'update',
      to: 'api',
      using: sql`followee_id = ${me}`,
      withCheck: sql`followee_id = ${me}`,
    }),
    pgPolicy('folgen_beenden', {
      for: 'delete',
      to: 'api',
      using: sql`follower_id = ${me} or followee_id = ${me}`,
    }),
  ],
).enableRLS();

export const block = pgTable(
  'block',
  {
    blockerId: userRef(),
    blockedId: userRef(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerId, table.blockedId] }),
    check('nicht_sich_selbst_blockieren', sql`blocker_id <> blocked_id`),
    pgPolicy('blockieren_eigene', {
      for: 'all',
      to: 'api',
      using: sql`blocker_id = ${me}`,
      withCheck: sql`blocker_id = ${me}`,
    }),
  ],
).enableRLS();

/** Sichtbar ist, was der Nutzer vom Workout sehen darf (RLS von workout in der Unterabfrage). */
const workoutVisible = sql`exists (select 1 from workout w where w.id = workout_id)`;

export const workoutLike = pgTable(
  'workout_like',
  {
    workoutId: uuid()
      .notNull()
      .references(() => workout.id, { onDelete: 'cascade' }),
    userId: userRef(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workoutId, table.userId] }),
    pgPolicy('like_lesen', { for: 'select', to: 'api', using: workoutVisible }),
    pgPolicy('like_setzen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`user_id = ${me} and ${workoutVisible}`,
    }),
    pgPolicy('like_entfernen', { for: 'delete', to: 'api', using: sql`user_id = ${me}` }),
  ],
).enableRLS();

export const moderationStatus = pgEnum('moderation_status', ['visible', 'hidden']);

export const workoutComment = pgTable(
  'workout_comment',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    workoutId: uuid()
      .notNull()
      .references(() => workout.id, { onDelete: 'cascade' }),
    authorId: userRef(),
    body: text().notNull(),
    moderationStatus: moderationStatus().notNull().default('visible'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.workoutId),
    check('kommentar_laenge', sql`char_length(body) between 1 and 2000`),
    pgPolicy('kommentar_lesen', {
      for: 'select',
      to: 'api',
      using: sql`(${workoutVisible} and (moderation_status = 'visible' or author_id = ${me})
        and not app.is_blocked_between(author_id)) or ${isAdmin}
        or exists (select 1 from workout w where w.id = workout_id and w.user_id = ${me})`,
    }),
    pgPolicy('kommentar_schreiben', {
      for: 'insert',
      to: 'api',
      withCheck: sql`author_id = ${me} and moderation_status = 'visible' and ${workoutVisible}`,
    }),
    // Admins blenden aus (nur moderation_status, siehe Rechte in der Migration).
    pgPolicy('kommentar_moderieren', {
      for: 'update',
      to: 'api',
      using: isAdmin,
      withCheck: isAdmin,
    }),
    // Löschen: Autor, Eigentümer des Workouts oder Admin.
    pgPolicy('kommentar_loeschen', {
      for: 'delete',
      to: 'api',
      using: sql`author_id = ${me} or ${isAdmin}
        or exists (select 1 from workout w where w.id = workout_id and w.user_id = ${me})`,
    }),
  ],
).enableRLS();

/**
 * Gesperrte Konten (#96). Ein Trigger beendet beim Sperren alle Sitzungen,
 * Better Auth lässt keine neue Anmeldung zu (app.is_banned).
 */
export const userBan = pgTable(
  'user_ban',
  {
    userId: uuid()
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    bannedBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    reason: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check('sperre_grund_laenge', sql`char_length(reason) between 1 and 1000`),
    pgPolicy('sperre_admin', { for: 'all', to: 'api', using: isAdmin, withCheck: isAdmin }),
  ],
).enableRLS();

export const reportTarget = pgEnum('report_target', ['workout', 'comment', 'user']);
export const reportStatus = pgEnum('report_status', ['open', 'resolved', 'dismissed']);

export const report = pgTable(
  'report',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    reporterId: userRef(),
    targetType: reportTarget().notNull(),
    targetId: uuid().notNull(),
    /** Wem das Gemeldete gehört. Setzt die API beim Melden, Admins sehen private Workouts nicht. */
    targetUserId: uuid().references(() => user.id, { onDelete: 'cascade' }),
    reason: text().notNull(),
    /** Freiwillige Begründung der meldenden Person, sehen nur sie und Admins. */
    details: text().notNull().default(''),
    status: reportStatus().notNull().default('open'),
    handledBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    handledAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.status),
    check('meldung_laenge', sql`char_length(reason) between 1 and 1000`),
    check('meldung_text_laenge', sql`char_length(details) <= 1000`),
    pgPolicy('meldung_lesen', {
      for: 'select',
      to: 'api',
      using: sql`reporter_id = ${me} or ${isAdmin}`,
    }),
    pgPolicy('meldung_erstellen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`reporter_id = ${me} and status = 'open'`,
    }),
    // Ergänzen der eigenen offenen Meldung, Spaltenrechte nur für reason und details.
    pgPolicy('meldung_ergaenzen', {
      for: 'update',
      to: 'api',
      using: sql`reporter_id = ${me} and status = 'open'`,
      withCheck: sql`reporter_id = ${me} and status = 'open'`,
    }),
    pgPolicy('meldung_bearbeiten', {
      for: 'update',
      to: 'api',
      using: isAdmin,
      withCheck: isAdmin,
    }),
  ],
).enableRLS();

// --- Rekorde und Meilensteine -------------------------------------------------

export const recordType = pgEnum('record_type', [
  'heaviest_weight',
  'best_e1rm',
  'most_reps',
  'best_set_volume',
  'best_workout_volume',
]);

/** Abgeleitet aus den Sätzen, jederzeit neu berechenbar (@gt/domain). */
export const personalRecord = pgTable(
  'personal_record',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: userRef(),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    type: recordType().notNull(),
    value: numeric({ mode: 'number' }).notNull(),
    workoutSetId: uuid().references(() => workoutSet.id, { onDelete: 'set null' }),
    workoutId: uuid().references(() => workout.id, { onDelete: 'set null' }),
    achievedAt: timestamp({ withTimezone: true }).notNull(),
    supersededAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
    serverSeq: bigint({ mode: 'number' })
      .notNull()
      .default(sql`nextval('app.sync_seq')`),
  },
  (table) => [
    index().on(table.workoutSetId),
    index().on(table.workoutId),
    index().on(table.exerciseId),
    index().on(table.userId, table.exerciseId, table.type),
    index().on(table.userId, table.serverSeq),
    pgPolicy('rekord_eigene', {
      for: 'all',
      to: 'api',
      using: sql`user_id = ${me}`,
      withCheck: sql`user_id = ${me}`,
    }),
    pgPolicy('rekord_trainer', {
      for: 'select',
      to: 'api',
      using: sql`app.is_active_trainer_of(user_id)`,
    }),
    // Community: Rekorde eines Workouts, das der Nutzer sehen darf (die Sätze sieht er ohnehin).
    pgPolicy('rekord_community', {
      for: 'select',
      to: 'api',
      using: sql`workout_id is not null and exists (select 1 from workout w where w.id = workout_id)`,
    }),
  ],
).enableRLS();

export const milestoneDefinition = pgTable(
  'milestone_definition',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    key: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(''),
    iconMediaId: uuid(),
    // z. B. {"metric":"workout_count","threshold":100}. Regeltypen kennt @gt/domain.
    rule: jsonb().notNull(),
    active: boolean().notNull().default(true),
  },
  () => [
    check('regel_objekt', sql`jsonb_typeof(rule) = 'object' and rule ? 'metric'`),
    pgPolicy('meilenstein_lesen', {
      for: 'select',
      to: 'api',
      using: sql`(active and ${isSignedIn}) or ${isAdmin}`,
    }),
    pgPolicy('meilenstein_admin', { for: 'all', to: 'api', using: isAdmin, withCheck: isAdmin }),
  ],
).enableRLS();

export const userMilestone = pgTable(
  'user_milestone',
  {
    userId: userRef(),
    milestoneId: uuid()
      .notNull()
      .references(() => milestoneDefinition.id, { onDelete: 'cascade' }),
    achievedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    workoutId: uuid().references(() => workout.id, { onDelete: 'set null' }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.milestoneId] }),
    index().on(table.workoutId),
    pgPolicy('meilenstein_eigene', {
      for: 'all',
      to: 'api',
      using: sql`user_id = ${me}`,
      withCheck: sql`user_id = ${me}`,
    }),
  ],
).enableRLS();

/**
 * Adressen gelöschter gesperrter Konten, nur als HMAC (#295). Ohne Verweis auf
 * ein Konto, das gibt es dann nicht mehr. Die Anmeldung liest und schreibt, die
 * API darf nur Abgelaufenes wegräumen. Die Rechte stehen in der Migration.
 */
export const bannedEmail = pgTable(
  'banned_email',
  {
    emailHmac: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  () => [
    pgPolicy('sperrabdruck_anmeldung', {
      for: 'all',
      to: 'auth',
      using: sql`true`,
      withCheck: sql`true`,
    }),
    pgPolicy('sperrabdruck_abgelaufen_lesen', {
      for: 'select',
      to: 'api',
      using: sql`expires_at <= now()`,
    }),
    pgPolicy('sperrabdruck_abgelaufen_loeschen', {
      for: 'delete',
      to: 'api',
      using: sql`expires_at <= now()`,
    }),
  ],
).enableRLS();
