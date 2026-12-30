/**
 * Offline-Sync für die Handy-App (ADR 0008, #82).
 *
 * - POST /sync/push   Änderungen (Ordner, Routinen, Workouts) als Ganzes, idempotent
 * - GET  /sync/pull   alles seit einem Stand, inkl. Löschungen
 */
import { syncPullQuerySchema, syncPushSchema } from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database } from '../db/client.ts';
import { applyChange, type ChangeOutcome, pull } from '../training/sync.ts';
import {
  parseOr400,
  PG_CHARACTER_NOT_IN_REPERTOIRE,
  pgErrorCode,
  PG_FOREIGN_KEY_VIOLATION,
  PG_INSUFFICIENT_PRIVILEGE,
  UNSTORABLE_TEXT,
} from './validation.ts';

const PG_UNIQUE_VIOLATION = '23505';

export interface SyncRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

export function syncRoutes(app: FastifyInstance, { db }: SyncRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };

  app.post(
    '/sync/push',
    // Ein Push enthält bis zu 100 Änderungen, jede in eigener Transaktion.
    { ...signedIn, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseOr400(syncPushSchema, request.body, reply);
      if (input === undefined) return reply;
      const me = userId(request);
      const results = [];
      for (const change of input.changes) {
        let outcome: ChangeOutcome;
        try {
          outcome = await asUser(db, me, (tx) => applyChange(tx, me, change));
        } catch (error) {
          const code = pgErrorCode(error);
          // Fremde ID (Primärschlüssel vergeben) oder Verweis auf etwas, das es nicht gibt.
          if (code === PG_UNIQUE_VIOLATION) {
            outcome = { status: 'conflict', error: 'Diese ID ist schon vergeben.' };
          } else if (code === PG_FOREIGN_KEY_VIOLATION) {
            outcome = {
              status: 'invalid',
              fields: [{ field: 'data', message: 'Verweis ungültig.' }],
            };
          } else if (code === PG_CHARACTER_NOT_IN_REPERTOIRE) {
            outcome = { status: 'invalid', fields: [{ field: 'data', message: UNSTORABLE_TEXT }] };
          } else if (code === PG_INSUFFICIENT_PRIVILEGE) {
            // Sonst scheiterte der ganze Push, und die App schickte ihn immer wieder.
            request.log.error({ err: error }, 'Von der Datenbank abgelehnt');
            outcome = { status: 'invalid', fields: [{ field: 'data', message: 'Nicht erlaubt.' }] };
          } else {
            throw error;
          }
        }
        results.push({ type: change.type, id: change.id, ...outcome });
      }
      return { results };
    },
  );

  app.get('/sync/pull', signedIn, async (request, reply) => {
    const query = parseOr400(syncPullQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => pull(tx, me, query.since, query.limit));
  });
}
