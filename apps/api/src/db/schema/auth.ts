/**
 * Tabellen von Better Auth (ADR 0005) plus Rollen und Audit-Log.
 *
 * Die Anmeldung läuft über eine eigene Datenbankrolle "auth". Nur sie sieht
 * Sessions, Passwort-Hashes und 2FA-Geheimnisse. Die Rolle "api" sieht vom
 * Nutzer nur die eigene Zeile und nur unkritische Spalten (Rechte in der
 * Migration 0003). Felder und Typen entsprechen getAuthTables() von
 * Better Auth 1.7 mit den Plugins twoFactor und Rate Limit in der Datenbank.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { currentUserId } from '../rls.ts';
import { timestamps } from './betrieb.ts';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);

/** Better Auth darf alles, aber nur über die Rolle auth. */
const authOnly = () =>
  pgPolicy('nur_anmeldung', {
    for: 'all',
    to: 'auth',
    using: sql`true`,
    withCheck: sql`true`,
  });

const isAdmin = sql`app.has_role('admin')`;

export const user = pgTable(
  'user',
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    twoFactorEnabled: boolean().default(false),
    ...timestamps,
  },
  () => [
    authOnly(),
    pgPolicy('api_eigene_zeile', { for: 'select', to: 'api', using: sql`id = ${currentUserId}` }),
    // Trainer und Kunde sehen Name und E-Mail des Gegenübers, solange eine
    // Anfrage offen oder die Verbindung aktiv ist (#93).
    pgPolicy('api_verbundene_lesen', {
      for: 'select',
      to: 'api',
      using: sql`exists (select 1 from trainer_client_link l
        where l.status in ('requested', 'active')
          and ((l.trainer_id = ${currentUserId} and l.client_id = "user".id)
            or (l.client_id = ${currentUserId} and l.trainer_id = "user".id)))`,
    }),
    // Admins sehen Name und E-Mail der Personen, die an einer Meldung beteiligt
    // sind, für die Mails nach der Entscheidung (#115, Digital Services Act).
    pgPolicy('api_admin_meldungen', {
      for: 'select',
      to: 'api',
      using: sql`${isAdmin} and exists (select 1 from report r
        where r.reporter_id = "user".id or r.target_user_id = "user".id)`,
    }),
  ],
).enableRLS();

export const session = pgTable(
  'session',
  {
    id: id(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    ipAddress: text(),
    userAgent: text(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [index().on(table.userId), authOnly()],
).enableRLS();

export const account = pgTable(
  'account',
  {
    id: id(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    ...timestamps,
  },
  (table) => [index().on(table.userId), authOnly()],
).enableRLS();

export const verification = pgTable(
  'verification',
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ...timestamps,
  },
  (table) => [index().on(table.identifier), authOnly()],
).enableRLS();

export const twoFactor = pgTable(
  'two_factor',
  {
    id: id(),
    secret: text().notNull(),
    backupCodes: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    verified: boolean().default(true),
    failedVerificationCount: integer().default(0),
    lockedUntil: timestamp({ withTimezone: true }),
  },
  (table) => [index().on(table.userId), index().on(table.secret), authOnly()],
).enableRLS();

export const rateLimit = pgTable(
  'rate_limit',
  {
    id: id(),
    key: text().notNull().unique(),
    count: integer().notNull(),
    lastRequest: bigint({ mode: 'number' }).notNull(),
  },
  () => [authOnly()],
).enableRLS();

export const roleName = pgEnum('role_name', ['admin', 'trainer']);

/**
 * Sonderrollen. Jeder angemeldete Nutzer ist "Nutzer", "Kunde" ergibt sich
 * aus einer aktiven Trainer-Verknüpfung. Policies fragen app.has_role().
 */
export const userRole = pgTable(
  'user_role',
  {
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: roleName().notNull(),
    grantedBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    pgPolicy('rollen_lesen', {
      for: 'select',
      to: 'api',
      using: sql`user_id = ${currentUserId} or ${isAdmin}`,
    }),
    pgPolicy('rollen_vergeben', { for: 'insert', to: 'api', withCheck: isAdmin }),
    pgPolicy('rollen_entziehen', { for: 'delete', to: 'api', using: isAdmin }),
  ],
).enableRLS();

/**
 * Nachweis für Anmeldungen und Rechteänderungen. Die Rollen api und auth
 * dürfen nur anhängen, lesen dürfen Admins. Keine Gesundheitsdaten in meta.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    actorId: uuid(),
    action: text().notNull(),
    targetType: text(),
    targetId: text(),
    ipHash: text(),
    meta: jsonb().notNull().default({}),
  },
  (table) => [
    index().on(table.at),
    index().on(table.actorId),
    pgPolicy('protokoll_schreiben', { for: 'insert', to: ['api', 'auth'], withCheck: sql`true` }),
    pgPolicy('protokoll_lesen', { for: 'select', to: 'api', using: isAdmin }),
  ],
).enableRLS();
