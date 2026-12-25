/**
 * Einwilligungen, Körperdaten und Trainer-Verknüpfung.
 *
 * - consent: nur anhängend. Widerruf setzt revoked_at, gelöscht wird nichts.
 * - body_measurement: Gesundheitsdaten (Art. 9 DSGVO). Schreiben nur mit
 *   aktiver Einwilligung health_data, Trainer lesen nur mit trainer_sharing.
 * - trainer_client_link: Der Kunde fragt an, der Trainer nimmt an oder lehnt
 *   ab, beide können beenden. Erlaubte Übergänge prüft ein Trigger.
 *
 * app.is_active_trainer_of(client) ist die einzige Stelle, die Trainerzugriff
 * entscheidet: aktive Verknüpfung UND nicht widerrufene Einwilligung.
 */
import { BODY_METRICS } from '@gt/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { currentUserId } from '../rls.ts';
import { user } from './auth.ts';
import { workout } from './training.ts';

const me = currentUserId;

export const consentPurpose = pgEnum('consent_purpose', [
  'terms',
  'privacy',
  'health_data',
  'trainer_sharing',
]);

export const consent = pgTable(
  'consent',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    purpose: consentPurpose().notNull(),
    // Version des Textes, dem zugestimmt wurde.
    version: text().notNull(),
    grantedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    index().on(table.userId, table.purpose),
    check('widerruf_nach_erteilung', sql`revoked_at is null or revoked_at >= granted_at`),
    pgPolicy('einwilligung_lesen', { for: 'select', to: 'api', using: sql`user_id = ${me}` }),
    pgPolicy('einwilligung_erteilen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`user_id = ${me} and revoked_at is null`,
    }),
    pgPolicy('einwilligung_widerrufen', {
      for: 'update',
      to: 'api',
      using: sql`user_id = ${me} and revoked_at is null`,
      withCheck: sql`user_id = ${me} and revoked_at is not null`,
    }),
  ],
).enableRLS();

export const linkStatus = pgEnum('link_status', ['requested', 'active', 'declined', 'ended']);

export const trainerClientLink = pgTable(
  'trainer_client_link',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    trainerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: linkStatus().notNull().default('requested'),
    // Einwilligung trainer_sharing, die der Kunde mit der Anfrage erteilt hat.
    consentId: uuid()
      .notNull()
      .references(() => consent.id),
    requestedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // Pro Paar höchstens eine offene oder aktive Verknüpfung.
    uniqueIndex('verknuepfung_offen')
      .on(table.trainerId, table.clientId)
      .where(sql`status in ('requested', 'active')`),
    index().on(table.clientId),
    check('nicht_sich_selbst', sql`trainer_id <> client_id`),
    pgPolicy('verknuepfung_lesen', {
      for: 'select',
      to: 'api',
      using: sql`client_id = ${me} or trainer_id = ${me}`,
    }),
    pgPolicy('verknuepfung_anfragen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`client_id = ${me} and status = 'requested'
        and app.user_has_role(trainer_id, 'trainer')
        and app.owns_active_consent(consent_id, 'trainer_sharing')`,
    }),
    pgPolicy('verknuepfung_entscheiden', {
      for: 'update',
      to: 'api',
      using: sql`client_id = ${me} or trainer_id = ${me}`,
      withCheck: sql`client_id = ${me} or trainer_id = ${me}`,
    }),
  ],
).enableRLS();

/** Feedback des Trainers zu einem Workout. Sehen nur Trainer und Kunde. */
export const trainerFeedback = pgTable(
  'trainer_feedback',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    workoutId: uuid().notNull(),
    clientId: uuid().notNull(),
    trainerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.workoutId),
    foreignKey({
      columns: [table.workoutId, table.clientId],
      foreignColumns: [workout.id, workout.userId],
    }).onDelete('cascade'),
    check('feedback_laenge', sql`char_length(body) between 1 and 4000`),
    pgPolicy('feedback_lesen', {
      for: 'select',
      to: 'api',
      using: sql`client_id = ${me} or trainer_id = ${me}`,
    }),
    pgPolicy('feedback_schreiben', {
      for: 'insert',
      to: 'api',
      withCheck: sql`trainer_id = ${me} and app.is_active_trainer_of(client_id)`,
    }),
    pgPolicy('feedback_loeschen', { for: 'delete', to: 'api', using: sql`trainer_id = ${me}` }),
  ],
).enableRLS();

// Liste aus @gt/contracts, damit API und App dieselben Schlüssel kennen.
export { BODY_METRICS };

export const bodyMeasurement = pgTable(
  'body_measurement',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    measuredAt: timestamp({ withTimezone: true }).notNull(),
    metricKey: text().notNull(),
    value: numeric({ mode: 'number' }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
    serverSeq: bigint({ mode: 'number' })
      .notNull()
      .default(sql`nextval('app.sync_seq')`),
  },
  (table) => [
    index().on(table.userId, table.serverSeq),
    check(
      'koerperwert_bekannt',
      sql.raw(`metric_key in (${BODY_METRICS.map((key) => `'${key}'`).join(', ')})`),
    ),
    check('koerperwert_sinnvoll', sql`value > 0 and value < 1000`),
    pgPolicy('koerperdaten_lesen', {
      for: 'select',
      to: 'api',
      using: sql`user_id = ${me} or app.is_active_trainer_of(user_id)`,
    }),
    // Schreiben nur mit Einwilligung. Ohne sie kann der Nutzer nur noch löschen.
    pgPolicy('koerperdaten_schreiben', {
      for: 'insert',
      to: 'api',
      withCheck: sql`user_id = ${me} and app.has_consent('health_data')`,
    }),
    pgPolicy('koerperdaten_aendern', {
      for: 'update',
      to: 'api',
      using: sql`user_id = ${me}`,
      withCheck: sql`user_id = ${me} and app.has_consent('health_data')`,
    }),
    pgPolicy('koerperdaten_loeschen', { for: 'delete', to: 'api', using: sql`user_id = ${me}` }),
  ],
).enableRLS();
