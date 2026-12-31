/**
 * Datenexport (Art. 15 und 20 DSGVO, #60). JSON mit allen eigenen Daten und
 * eine CSV mit allen Sätzen zum Weiterverarbeiten in Tabellen oder anderen Apps.
 *
 * Interne Felder (user_id, server_seq) fehlen, gelöschte Einträge auch. Bilder
 * stehen nur als Metadaten drin, die Dateien liefert /media.
 */
import { sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';

/** Tabelle und Spalte mit dem Eigentümer. Feste Liste, wird nie aus Eingaben gebaut. */
const OWNED_TABLES: readonly (readonly [string, string])[] = [
  ['profile', 'user_id'],
  ['consent', 'user_id'],
  ['user_role', 'user_id'],
  ['routine_folder', 'user_id'],
  ['routine', 'user_id'],
  ['routine_exercise', 'user_id'],
  ['routine_set', 'user_id'],
  ['workout', 'user_id'],
  ['workout_exercise', 'user_id'],
  ['workout_set', 'user_id'],
  ['personal_record', 'user_id'],
  ['user_milestone', 'user_id'],
  ['body_measurement', 'user_id'],
  ['trainer_client_link', 'client_id'],
  ['trainer_feedback', 'client_id'],
  ['follow', 'follower_id'],
  ['block', 'blocker_id'],
  ['workout_like', 'user_id'],
  ['workout_comment', 'author_id'],
  ['report', 'reporter_id'],
  ['exercise', 'owner_id'],
  ['exercise_favorite', 'user_id'],
  ['media', 'owner_id'],
];

const INTERNAL = ['user_id', 'server_seq', 'deleted_at'];

export async function exportJson(tx: Transaction, userId: string): Promise<object> {
  const [account] = (
    await tx.execute<Record<string, unknown>>(sql`
      select id, name, email, email_verified, two_factor_enabled, created_at
      from "user" where id = ${userId}`)
  ).rows;

  const data: Record<string, unknown[]> = {};
  for (const [table, owner] of OWNED_TABLES) {
    const result = await tx.execute<{ row: Record<string, unknown> }>(
      sql`select to_jsonb(t) as row from ${sql.identifier(table)} t
          where ${sql.identifier(owner)} = ${userId}`,
    );
    data[table] = result.rows
      .map((entry) => entry.row)
      .filter((row) => row['deleted_at'] === undefined || row['deleted_at'] === null)
      .map((row) =>
        Object.fromEntries(Object.entries(row).filter(([key]) => !INTERNAL.includes(key))),
      );
  }

  // Namen und Anleitungen der eigenen Übungen.
  const translations = await tx.execute<{ row: Record<string, unknown> }>(sql`
    select to_jsonb(tr) as row from exercise_translation tr
    join exercise e on e.id = tr.exercise_id
    where e.owner_id = ${userId} and e.deleted_at is null`);
  data['exercise_translation'] = translations.rows.map((entry) => entry.row);

  // Name und Typ fremder Übungen in eigenen Routinen und Workouts (Trainer,
  // gelöschtes Konto, Katalog), sonst stünden dort nur Kennungen.
  const referenced = await tx.execute<{ row: Record<string, unknown> }>(sql`
    select jsonb_build_object('exercise_id', l.id, 'name', l.name,
                              'exercise_type', l.exercise_type) as row
    from app.shared_exercise_labels(array(
      select exercise_id from workout_exercise where user_id = ${userId}
      union select exercise_id from routine_exercise where user_id = ${userId}
    )) l
    where not exists (select 1 from exercise e where e.id = l.id and e.owner_id = ${userId})`);
  data['referenced_exercise'] = referenced.rows.map((entry) => entry.row);

  return {
    format: 'goldstein-training-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account,
    data,
  };
}

const CSV_COLUMNS = [
  'workout_id',
  'workout_name',
  'started_at',
  'ended_at',
  'exercise',
  'exercise_position',
  'set_position',
  'set_type',
  'completed',
  'weight_kg',
  'reps',
  'duration_s',
  'distance_m',
  'exercise_notes',
  'workout_notes',
] as const;

/**
 * Ein Feld für CSV. Werte, die mit =, +, - oder @ beginnen, bekommen ein
 * Hochkomma davor, damit Tabellenprogramme sie nicht als Formel ausführen
 * (CSV-Injection, OWASP).
 */
export function csvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Alle Sätze abgeschlossener Workouts, eine Zeile pro Satz, älteste zuerst. */
export async function exportWorkoutsCsv(tx: Transaction, userId: string): Promise<string> {
  const rows = await tx.execute<Record<(typeof CSV_COLUMNS)[number], unknown>>(sql`
    select w.id as workout_id, w.name as workout_name, w.started_at, w.ended_at,
           coalesce(tr.name, shared.name, '') as exercise, we.position + 1 as exercise_position,
           s.position + 1 as set_position, s.set_type, (s.completed_at is not null) as completed,
           s.weight_kg, s.reps, s.duration_s, s.distance_m,
           we.notes as exercise_notes, w.notes as workout_notes
    from workout w
    join workout_exercise we on we.workout_id = w.id and we.deleted_at is null
    join workout_set s on s.workout_exercise_id = we.id and s.deleted_at is null
    left join exercise_translation tr on tr.exercise_id = we.exercise_id and tr.locale = 'de'
    -- Namen unsichtbarer Übungen (Trainer, gelöschtes Konto), einmal für alle geholt.
    left join app.shared_exercise_labels(array(
      select distinct x.exercise_id from workout_exercise x where x.user_id = ${userId}
    )) shared on shared.id = we.exercise_id
    where w.user_id = ${userId} and w.deleted_at is null and w.ended_at is not null
    order by w.started_at, we.position, s.position`);
  const lines = [CSV_COLUMNS.join(',')];
  for (const row of rows.rows) {
    lines.push(CSV_COLUMNS.map((column) => csvField(row[column])).join(','));
  }
  // BOM, damit Excel die Umlaute richtig liest.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
