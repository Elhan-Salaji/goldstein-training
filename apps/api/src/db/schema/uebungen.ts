/**
 * Übungen und Stammdaten (ADR 0011, 0012).
 *
 * Globale Übungen (owner_id NULL) kommen aus wger oder vom Admin, eigene
 * Übungen gehören einem Nutzer und sind nur für ihn sichtbar. IDs bleiben
 * für immer gleich, Workouts verweisen nur auf die ID.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { EXERCISE_TYPES } from '@gt/contracts';
import { currentUserId, isSignedIn } from '../rls.ts';
import { user } from './auth.ts';
import { timestamps } from './betrieb.ts';
import { media } from './medien.ts';

const isAdmin = sql`app.has_role('admin')`;
/** Verwaiste Übungen sind auch für Admins keine globalen Übungen (ADR 0019). */
const adminOnGlobal = sql`orphaned_at is null and ${isAdmin}`;

/** Stammdaten: lesen alle Angemeldeten, schreiben Admins. */
const masterDataPolicies = (name: string) => [
  pgPolicy(`${name}_lesen`, { for: 'select', to: 'api', using: isSignedIn }),
  pgPolicy(`${name}_admin`, { for: 'all', to: 'api', using: isAdmin, withCheck: isAdmin }),
];

/**
 * Muskelgruppen für die Übungsliste und die Statistik (#142). Jeder Muskel
 * gehört zu genau einer Gruppe, eine Übung zu den Gruppen ihrer primären Muskeln.
 */
export const muscleGroup = pgTable(
  'muscle_group',
  {
    id: smallint().primaryKey(),
    key: text().notNull().unique(),
    nameDe: text().notNull(),
    /** Reihenfolge in Filter und Statistik. */
    position: smallint().notNull(),
  },
  () => masterDataPolicies('muskelgruppe'),
).enableRLS();

export const muscle = pgTable(
  'muscle',
  {
    id: smallint().primaryKey(),
    key: text().notNull().unique(),
    nameDe: text().notNull(),
    nameLatin: text().notNull(),
    isFront: boolean().notNull(),
    groupId: smallint()
      .notNull()
      .references(() => muscleGroup.id),
  },
  () => masterDataPolicies('muskel'),
).enableRLS();

export const equipment = pgTable(
  'equipment',
  {
    id: smallint().primaryKey(),
    key: text().notNull().unique(),
    nameDe: text().notNull(),
  },
  () => masterDataPolicies('geraet'),
).enableRLS();

export const exerciseCategory = pgTable(
  'exercise_category',
  {
    id: smallint().primaryKey(),
    key: text().notNull().unique(),
    nameDe: text().notNull(),
  },
  () => masterDataPolicies('kategorie'),
).enableRLS();

export const exerciseSource = pgEnum('exercise_source', ['wger', 'admin', 'user']);
export const exerciseStatus = pgEnum('exercise_status', ['active', 'hidden']);
export const muscleRole = pgEnum('muscle_role', ['primary', 'secondary']);

export { EXERCISE_TYPES };

const typeList = EXERCISE_TYPES.map((type) => `'${type}'`).join(', ');

export const exercise = pgTable(
  'exercise',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    ownerId: uuid().references(() => user.id, { onDelete: 'cascade' }),
    source: exerciseSource().notNull(),
    // Kennung in der Quelle, bei wger die UUID der Übung.
    sourceRef: text(),
    license: text(),
    licenseAuthor: text(),
    licenseUrl: text(),
    status: exerciseStatus().notNull().default('active'),
    exerciseType: text().notNull().default('weight_reps'),
    // Von Hand gesetzt: Der wger-Import überschreibt den Typ dann nicht mehr.
    exerciseTypeManual: boolean().notNull().default(false),
    // Von einem Admin bearbeitet: Der Import ändert dann nur noch die Lizenzangaben,
    // und die Namensnennung weist auf die Änderung hin (CC-BY-SA 4.0, Abschnitt 3a).
    adminEditedAt: timestamp({ withTimezone: true }),
    categoryId: smallint().references(() => exerciseCategory.id),
    ...timestamps,
    deletedAt: timestamp({ withTimezone: true }),
    // Konto des Eigentümers gelöscht: Die Zeile bleibt nur, weil Routinen oder
    // Workouts anderer auf sie zeigen (Trigger in Migration 0038, ADR 0019).
    orphanedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    unique().on(table.source, table.sourceRef),
    index().on(table.ownerId),
    check('exercise_type_bekannt', sql.raw(`exercise_type in (${typeList})`)),
    // Eigene Übungen haben einen Eigentümer, globale nie, verwaiste nicht mehr.
    check(
      'exercise_eigentuemer',
      sql`(owner_id is not null) = (source = 'user' and orphaned_at is null)`,
    ),
    check(
      'exercise_verwaist',
      sql`orphaned_at is null or (source = 'user' and status = 'hidden' and deleted_at is not null)`,
    ),
    pgPolicy('uebung_lesen', {
      for: 'select',
      to: 'api',
      using: sql`(owner_id is null and status = 'active' and ${isSignedIn})
        or owner_id = ${currentUserId} or (${adminOnGlobal})`,
    }),
    pgPolicy('uebung_anlegen', {
      for: 'insert',
      to: 'api',
      withCheck: sql`(source = 'user' and owner_id = ${currentUserId})
        or (owner_id is null and ${adminOnGlobal})`,
    }),
    pgPolicy('uebung_aendern', {
      for: 'update',
      to: 'api',
      using: sql`owner_id = ${currentUserId} or (owner_id is null and ${adminOnGlobal})`,
      withCheck: sql`(source = 'user' and owner_id = ${currentUserId})
        or (owner_id is null and ${adminOnGlobal})`,
    }),
    pgPolicy('uebung_loeschen', {
      for: 'delete',
      to: 'api',
      using: sql`owner_id = ${currentUserId} or (owner_id is null and ${adminOnGlobal})`,
    }),
  ],
).enableRLS();

/** Kindtabellen: sichtbar und änderbar, wenn die Übung es ist (RLS der Übung gilt in der Unterabfrage). */
const childPolicies = (name: string) => {
  const visible = sql`exists (select 1 from exercise e where e.id = exercise_id)`;
  const editable = sql`exists (select 1 from exercise e where e.id = exercise_id
    and (e.owner_id = ${currentUserId} or (e.owner_id is null and ${isAdmin})))`;
  return [
    pgPolicy(`${name}_lesen`, { for: 'select', to: 'api', using: visible }),
    pgPolicy(`${name}_schreiben`, { for: 'all', to: 'api', using: editable, withCheck: editable }),
  ];
};

export const exerciseTranslation = pgTable(
  'exercise_translation',
  {
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    name: text().notNull(),
    instructions: text().notNull().default(''),
    // wger lizenziert jede Übersetzung einzeln.
    license: text(),
    licenseAuthor: text(),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.locale] }),
    check('uebersetzung_sprache', sql`locale in ('de', 'en')`),
    index('exercise_translation_name_idx').using('gin', sql`to_tsvector('simple', ${table.name})`),
    ...childPolicies('uebersetzung'),
  ],
).enableRLS();

export const exerciseMuscle = pgTable(
  'exercise_muscle',
  {
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    muscleId: smallint()
      .notNull()
      .references(() => muscle.id),
    role: muscleRole().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.muscleId] }),
    ...childPolicies('uebung_muskel'),
  ],
).enableRLS();

export const exerciseEquipment = pgTable(
  'exercise_equipment',
  {
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    equipmentId: smallint()
      .notNull()
      .references(() => equipment.id),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.equipmentId] }),
    ...childPolicies('uebung_geraet'),
  ],
).enableRLS();

/** Bilder einer Übung, Reihenfolge über position, ein Hauptbild für Listen. */
export const exerciseMedia = pgTable(
  'exercise_media',
  {
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    mediaId: uuid()
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    position: smallint().notNull().default(0),
    isMain: boolean().notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.mediaId] }),
    index().on(table.mediaId),
    ...childPolicies('uebung_medien'),
  ],
).enableRLS();

/**
 * Favoriten (#80): pro Nutzer, nur für Übungen, die er sehen kann. Andere
 * sehen fremde Favoriten nie.
 */
export const exerciseFavorite = pgTable(
  'exercise_favorite',
  {
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.exerciseId] }),
    index().on(table.exerciseId),
    pgPolicy('favorit_eigene', {
      for: 'all',
      to: 'api',
      using: sql`user_id = ${currentUserId}`,
      withCheck: sql`user_id = ${currentUserId} and exists (select 1 from exercise e where e.id = exercise_id)`,
    }),
  ],
).enableRLS();
