/**
 * Statistiken und Meilenstein-Fortschritt (#58). Jeder sieht nur seine eigenen.
 *
 * - GET /stats/overview?range=        Summen, Wochen, Muskelverteilung
 * - GET /stats/exercises/:id?range=   Rekorde, Verlauf pro Workout, letzte Einheiten
 * - GET /milestones                   alle aktiven Meilensteine mit Fortschritt
 */
import {
  exerciseIdParamsSchema as idParamsSchema,
  monthStatsQuerySchema,
  statRangeQuerySchema,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database } from '../db/client.ts';
import { exerciseStats, milestoneProgress, monthStats, overviewStats } from '../training/stats.ts';
import { parseOr400 } from './validation.ts';

export interface StatsRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

export function statsRoutes(app: FastifyInstance, { db }: StatsRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };

  app.get('/stats/overview', signedIn, async (request, reply) => {
    const query = parseOr400(statRangeQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => overviewStats(tx, query.range, me));
  });

  app.get('/stats/month', signedIn, async (request, reply) => {
    const query = parseOr400(monthStatsQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => monthStats(tx, me, query.month));
  });

  app.get('/stats/exercises/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const query = params && parseOr400(statRangeQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const me = userId(request);
    const stats = await asUser(db, me, (tx) => exerciseStats(tx, me, params.id, query.range));
    return stats ?? reply.code(404).send({ error: 'Übung nicht gefunden' });
  });

  app.get('/milestones', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => milestoneProgress(tx, me));
  });
}
