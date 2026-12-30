/**
 * Routinen, Workouts und Sätze (Datenmodell Abschnitte Routinen, Workouts,
 * Messgrößen).
 *
 * - Jede Zeile trägt user_id. Kindtabellen hängen über (parent_id, user_id)
 *   am Elternteil, so kann niemand Sätze in fremde Workouts hängen, auch
 *   nicht mit einer erratenen ID. Die Datenbank erzwingt das selbst.
 * - Sync (ADR 0008): server_seq aus einer Sequenz, updated_at, deleted_at.
 *   Der Trigger app.touch_sync() setzt beides bei jedem Schreiben.
 * - Gespeichert wird metrisch. Satzwerte stehen in metrics (jsonb), die
 *   häufigen Werte zusätzlich als generierte Spalten für Abfragen.
 */
import { type SQL, sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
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
import { currentUserId, isSignedIn } from '../rls.ts';
import { user } from './auth.ts';
import { exercise } from './uebungen.ts';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);

const owner = () =>
  uuid()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

/** Spalten für die Offline-Synchronisation. */
const sync = () => ({
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp({ withTimezone: true }),
  serverSeq: bigint({ mode: 'number' })
    .notNull()
    .default(sql`nextval('app.sync_seq')`),
});

/** Nur der Eigentümer liest und schreibt. Trainer und Follower kommen als weitere Policies dazu. */
const ownerOnly = (name: string, extraCheck?: SQL) => {
  const own = sql`user_id = ${currentUserId}`;
  const checkSql = extraCheck === undefined ? own : sql`${own} and (${extraCheck})`;
  return pgPolicy(`${name}_eigentuemer`, {
    for: 'all',
    to: 'api',
    using: own,
    withCheck: checkSql,
  });
};

/**
 * Übungen nur, wenn der Nutzer sie sehen darf (global oder eigene) oder sie schon
 * in seinen Routinen oder Workouts stecken, etwa eine eigene Übung des Trainers.
 * Die zweite Prüfung läuft nur, wenn die erste nicht greift.
 */
const usableExercise = sql`exists (select 1 from exercise e where e.id = exercise_id)
  or exists (select 1 from app.own_exercise_types(array[exercise_id]))`;

/** Trainer mit aktiver Verknüpfung und Einwilligung des Kunden lesen mit. */
const trainerReads = (name: string) =>
  pgPolicy(`${name}_trainer_lesen`, {
    for: 'select',
    to: 'api',
    using: sql`app.is_active_trainer_of(user_id)`,
  });

/** Die Übung steckt schon in dieser Routine (auch mit Löschmarke). */
const alreadyInRoutine = sql`app.routine_has_exercise(routine_id, exercise_id)`;

/** Trainer bearbeiten Routinen, die sie dem Kunden zugewiesen haben. */
const trainerEdits = (name: string, assigned: SQL, extraCheck?: SQL) => {
  const allowed = sql`app.is_active_trainer_of(user_id) and ${assigned}`;
  return pgPolicy(`${name}_trainer_bearbeiten`, {
    for: 'all',
    to: 'api',
    using: allowed,
    withCheck: extraCheck === undefined ? allowed : sql`${allowed} and (${extraCheck})`,
  });
};

const assignedByMe = sql`assigned_by_trainer_id = ${currentUserId}`;
const routineAssignedByMe = sql`exists (select 1 from routine r where r.id = routine_id
  and r.assigned_by_trainer_id = ${currentUserId})`;
const routineExerciseAssignedByMe = sql`exists (select 1 from routine_exercise re
  join routine r on r.id = re.routine_id
  where re.id = routine_exercise_id and r.assigned_by_trainer_id = ${currentUserId})`;

export const setType = pgEnum('set_type', ['warmup', 'normal', 'drop', 'failure']);
export const visibility = pgEnum('visibility', ['public', 'followers', 'private']);

// --- Messgrößen ---------------------------------------------------------------

export const metricDefinition = pgTable(
  'metric_definition',
  {
    key: text().primaryKey(),
    unitDimension: text().notNull(),
    valueType: text().notNull(),
    minValue: numeric({ mode: 'number' }).notNull(),
    maxValue: numeric({ mode: 'number' }).notNull(),
  },
  () => [
    check('messgroesse_typ', sql`value_type in ('integer', 'decimal')`),
    pgPolicy('messgroesse_lesen', { for: 'select', to: 'api', using: isSignedIn }),
  ],
).enableRLS();

export const exerciseTypeMetric = pgTable(
  'exercise_type_metric',
  {
    exerciseType: text().notNull(),
    metricKey: text()
      .notNull()
      .references(() => metricDefinition.key),
    required: boolean().notNull(),
    position: smallint().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseType, table.metricKey] }),
    pgPolicy('typ_messgroesse_lesen', { for: 'select', to: 'api', using: isSignedIn }),
  ],
).enableRLS();

// --- Routinen -----------------------------------------------------------------

export const routineFolder = pgTable(
  'routine_folder',
  {
    id: id(),
    userId: owner(),
    name: text().notNull(),
    position: integer().notNull().default(0),
    ...sync(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    index().on(table.userId, table.serverSeq),
    ownerOnly('ordner'),
  ],
).enableRLS();

export const routine = pgTable(
  'routine',
  {
    id: id(),
    userId: owner(),
    folderId: uuid(),
    name: text().notNull(),
    notes: text().notNull().default(''),
    // Vom Trainer zugewiesene Kopie: Wer sie zugewiesen hat und woher sie stammt.
    assignedByTrainerId: uuid().references(() => user.id, { onDelete: 'set null' }),
    sourceRoutineId: uuid(),
    ...sync(),
  },
  (table) => [
    index().on(table.sourceRoutineId),
    unique().on(table.id, table.userId),
    index().on(table.userId, table.serverSeq),
    foreignKey({
      columns: [table.folderId, table.userId],
      foreignColumns: [routineFolder.id, routineFolder.userId],
    }),
    foreignKey({ columns: [table.sourceRoutineId], foreignColumns: [table.id] }).onDelete(
      'set null',
    ),
    ownerOnly('routine'),
    trainerReads('routine'),
    trainerEdits('routine', assignedByMe),
  ],
).enableRLS();

export const routineExercise = pgTable(
  'routine_exercise',
  {
    id: id(),
    userId: owner(),
    routineId: uuid().notNull(),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    position: integer().notNull(),
    supersetGroup: smallint(),
    restSeconds: integer(),
    notes: text().notNull().default(''),
    ...sync(),
  },
  (table) => [
    index().on(table.routineId),
    index().on(table.exerciseId),
    unique().on(table.id, table.userId),
    index().on(table.userId, table.serverSeq),
    foreignKey({
      columns: [table.routineId, table.userId],
      foreignColumns: [routine.id, routine.userId],
    }).onDelete('cascade'),
    check('pause_sinnvoll', sql`rest_seconds is null or rest_seconds between 0 and 3600`),
    ownerOnly('routine_uebung', usableExercise),
    trainerReads('routine_uebung'),
    // Auch der Trainer setzt nur Übungen ein, die er verwenden darf oder die in
    // dieser Routine schon stecken (Übung eines früheren Trainers). Löschmarken
    // bleiben frei, sonst könnte er Übungen des Kunden nicht mehr entfernen.
    trainerEdits(
      'routine_uebung',
      routineAssignedByMe,
      sql`deleted_at is not null or ${usableExercise} or ${alreadyInRoutine}`,
    ),
    // Beim Einfügen gilt die Ausnahme für Löschmarken nicht.
    pgPolicy('routine_uebung_einfuegen', {
      as: 'restrictive',
      for: 'insert',
      to: 'api',
      withCheck: sql`user_id = ${currentUserId} or ${usableExercise} or ${alreadyInRoutine}`,
    }),
  ],
).enableRLS();

export const routineSet = pgTable(
  'routine_set',
  {
    id: id(),
    userId: owner(),
    routineExerciseId: uuid().notNull(),
    position: integer().notNull(),
    setType: setType().notNull().default('normal'),
    targetMetrics: jsonb().notNull().default({}),
    ...sync(),
  },
  (table) => [
    index().on(table.routineExerciseId),
    index().on(table.userId, table.serverSeq),
    foreignKey({
      columns: [table.routineExerciseId, table.userId],
      foreignColumns: [routineExercise.id, routineExercise.userId],
    }).onDelete('cascade'),
    check('zielwerte_objekt', sql`jsonb_typeof(target_metrics) = 'object'`),
    ownerOnly('routine_satz'),
    trainerReads('routine_satz'),
    trainerEdits('routine_satz', routineExerciseAssignedByMe),
  ],
).enableRLS();

// --- Workouts -----------------------------------------------------------------

export const workout = pgTable(
  'workout',
  {
    id: id(),
    userId: owner(),
    routineId: uuid(),
    name: text().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    notes: text().notNull().default(''),
    // Datenschutz durch Voreinstellung: neue Workouts sieht nur der Nutzer selbst.
    visibility: visibility().notNull().default('private'),
    ...sync(),
  },
  (table) => [
    index().on(table.routineId),
    unique().on(table.id, table.userId),
    index().on(table.userId, table.serverSeq),
    index().on(table.userId, table.startedAt),
    foreignKey({
      columns: [table.routineId, table.userId],
      foreignColumns: [routine.id, routine.userId],
    }),
    check('workout_zeitraum', sql`ended_at is null or ended_at >= started_at`),
    ownerOnly('workout'),
    trainerReads('workout'),
    // Community: je nach Sichtbarkeit, nie bei Blockierung (app.can_see_workout).
    pgPolicy('workout_community_lesen', {
      for: 'select',
      to: 'api',
      using: sql`user_id <> ${currentUserId} and app.can_see_workout(user_id, visibility::text)`,
    }),
  ],
).enableRLS();

export const workoutExercise = pgTable(
  'workout_exercise',
  {
    id: id(),
    userId: owner(),
    workoutId: uuid().notNull(),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    position: integer().notNull(),
    supersetGroup: smallint(),
    restSeconds: integer(),
    notes: text().notNull().default(''),
    ...sync(),
  },
  (table) => [
    index().on(table.workoutId),
    index().on(table.exerciseId),
    unique().on(table.id, table.userId),
    index().on(table.userId, table.serverSeq),
    index().on(table.userId, table.exerciseId),
    foreignKey({
      columns: [table.workoutId, table.userId],
      foreignColumns: [workout.id, workout.userId],
    }).onDelete('cascade'),
    check('workout_pause_sinnvoll', sql`rest_seconds is null or rest_seconds between 0 and 3600`),
    ownerOnly('workout_uebung', usableExercise),
    trainerReads('workout_uebung'),
    pgPolicy('workout_uebung_community_lesen', {
      for: 'select',
      to: 'api',
      using: sql`exists (select 1 from workout w where w.id = workout_id)`,
    }),
  ],
).enableRLS();

const metric = (key: string, type: 'numeric' | 'integer') =>
  sql.raw(`((metrics ->> '${key}')::${type})`);

export const workoutSet = pgTable(
  'workout_set',
  {
    id: id(),
    userId: owner(),
    workoutExerciseId: uuid().notNull(),
    position: integer().notNull(),
    setType: setType().notNull().default('normal'),
    metrics: jsonb().notNull().default({}),
    completedAt: timestamp({ withTimezone: true }),
    // Aus metrics abgeleitet. Ein Wert, der keine Zahl ist, lässt das Speichern scheitern.
    weightKg: numeric({ mode: 'number' }).generatedAlwaysAs(metric('weight_kg', 'numeric')),
    reps: integer().generatedAlwaysAs(metric('reps', 'integer')),
    durationS: integer().generatedAlwaysAs(metric('duration_s', 'integer')),
    distanceM: numeric({ mode: 'number' }).generatedAlwaysAs(metric('distance_m', 'numeric')),
    ...sync(),
  },
  (table) => [
    index().on(table.workoutExerciseId),
    index().on(table.userId, table.serverSeq),
    foreignKey({
      columns: [table.workoutExerciseId, table.userId],
      foreignColumns: [workoutExercise.id, workoutExercise.userId],
    }).onDelete('cascade'),
    check('satzwerte_objekt', sql`jsonb_typeof(metrics) = 'object'`),
    // Grobe Grenzen gegen Tippfehler und Unsinn. Feine Prüfung pro Messgröße in der API.
    check('gewicht_sinnvoll', sql`weight_kg is null or weight_kg between 0 and 1000`),
    check('wiederholungen_sinnvoll', sql`reps is null or reps between 0 and 1000`),
    check('dauer_sinnvoll', sql`duration_s is null or duration_s between 0 and 86400`),
    check('strecke_sinnvoll', sql`distance_m is null or distance_m between 0 and 1000000`),
    ownerOnly('workout_satz'),
    trainerReads('workout_satz'),
    pgPolicy('workout_satz_community_lesen', {
      for: 'select',
      to: 'api',
      using: sql`exists (select 1 from workout_exercise we where we.id = workout_exercise_id)`,
    }),
  ],
).enableRLS();
