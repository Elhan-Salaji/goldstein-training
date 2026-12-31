/**
 * Offline-Sync (ADR 0008, #82). Synchronisiert werden ganze Einheiten:
 * Ordner, Routinen (mit Übungen und Sätzen) und Workouts (mit Übungen und
 * Sätzen). Der Inhalt hat dieselbe Form wie bei den REST-Routen, die IDs
 * vergibt die App (UUIDv7).
 */
import * as z from 'zod';
import { folderInputSchema, routineInputSchema } from './routines.ts';
import { workoutInputSchema } from './workouts.ts';

const id = z.uuid();

export const SYNC_TYPES = ['folder', 'routine', 'workout'] as const;
export type SyncType = (typeof SYNC_TYPES)[number];

/** Höchstens so viele Änderungen pro Push. */
export const MAX_PUSH_CHANGES = 100;

const workoutPut = z.strictObject({
  type: z.literal('workout'),
  op: z.literal('put'),
  id,
  /** Nur beim Anlegen wirksam, danach bleibt die Routine fest. */
  routineId: id.nullable().default(null),
  data: workoutInputSchema,
});

const routinePut = z.strictObject({
  type: z.literal('routine'),
  op: z.literal('put'),
  id,
  data: routineInputSchema,
});

const folderPut = z.strictObject({
  type: z.literal('folder'),
  op: z.literal('put'),
  id,
  data: folderInputSchema,
});

const remove = z.strictObject({ type: z.enum(SYNC_TYPES), op: z.literal('delete'), id });

export const syncChangeSchema = z.union([workoutPut, routinePut, folderPut, remove]);
export type SyncChange = z.infer<typeof syncChangeSchema>;

export const syncPushSchema = z.strictObject({
  changes: z.array(syncChangeSchema).min(1).max(MAX_PUSH_CHANGES),
});
export type SyncPush = z.infer<typeof syncPushSchema>;

/**
 * ok: übernommen. deleted: die Einheit ist gelöscht, Löschen gewinnt immer
 * (die App verwirft ihre Änderung). invalid: Prüfung fehlgeschlagen, Details
 * in fields. conflict: z. B. schon ein anderes Workout läuft, die ID ist
 * vergeben oder ein beendetes Workout sollte wieder laufen.
 */
export const SYNC_STATUS = ['ok', 'deleted', 'invalid', 'conflict'] as const;

export const syncPushResultSchema = z.object({
  results: z.array(
    z.object({
      type: z.enum(SYNC_TYPES),
      id,
      status: z.enum(SYNC_STATUS),
      error: z.string().optional(),
      fields: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
    }),
  ),
});
export type SyncPushResult = z.infer<typeof syncPushResultSchema>;

export const syncPullQuerySchema = z.strictObject({
  /** Zuletzt gesehener Stand, 0 = alles. */
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const setOut = z.object({
  setType: z.enum(['warmup', 'normal', 'drop', 'failure']),
  metrics: z.record(z.string(), z.number()),
});

export const syncPullSchema = z.object({
  folders: z.array(z.object({ id, name: z.string(), position: z.number().int() })),
  routines: z.array(
    z.object({
      id,
      name: z.string(),
      notes: z.string(),
      folderId: id.nullable(),
      assignedByTrainer: z.boolean(),
      exercises: z.array(
        z.object({
          exerciseId: id,
          supersetGroup: z.number().int().nullable(),
          restSeconds: z.number().int().nullable(),
          notes: z.string(),
          sets: z.array(
            z.object({ setType: setOut.shape.setType, targetMetrics: setOut.shape.metrics }),
          ),
        }),
      ),
    }),
  ),
  workouts: z.array(
    z.object({
      id,
      routineId: id.nullable(),
      name: z.string(),
      notes: z.string(),
      startedAt: z.iso.datetime({ offset: true }),
      endedAt: z.iso.datetime({ offset: true }).nullable(),
      exercises: z.array(
        z.object({
          exerciseId: id,
          supersetGroup: z.number().int().nullable(),
          restSeconds: z.number().int().nullable(),
          notes: z.string(),
          sets: z.array(setOut.extend({ completed: z.boolean() })),
        }),
      ),
    }),
  ),
  /** Gelöschte Einheiten, die App entfernt sie lokal. */
  deleted: z.array(z.object({ type: z.enum(SYNC_TYPES), id })),
  /** Als since für den nächsten Pull. */
  next: z.number().int(),
  /** Es gibt noch mehr, gleich weiter holen. */
  more: z.boolean(),
});
export type SyncPull = z.infer<typeof syncPullSchema>;
