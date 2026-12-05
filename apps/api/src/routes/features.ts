/**
 * Funktionen schalten (ADR 0012, #110). Den Stand für den eigenen Nutzer
 * liefert /me unter "features".
 *
 * - GET  /admin/features        alle Schalter mit Beschreibung
 * - PUT  /admin/features/:key   ein- oder ausschalten, mit Audit-Log
 */
import { featureFlagInputSchema, featureKeyParamsSchema } from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database } from '../db/client.ts';
import { listFeatureFlags, setFeatureFlag } from '../features/flags.ts';
import { parseOr400 } from './validation.ts';

export interface FeatureRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

export function featureRoutes(app: FastifyInstance, { db }: FeatureRouteOptions): void {
  const admin = { preHandler: app.requireUser({ role: 'admin' }) };

  app.get('/admin/features', admin, (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listFeatureFlags(tx));
  });

  app.put('/admin/features/:key', admin, async (request, reply) => {
    const params = parseOr400(featureKeyParamsSchema, request.params, reply);
    const input = params && parseOr400(featureFlagInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const saved = await asUser(db, me, (tx) => setFeatureFlag(tx, me, params.key, input.enabled));
    return saved ?? reply.code(404).send({ error: 'Schalter nicht gefunden' });
  });
}
