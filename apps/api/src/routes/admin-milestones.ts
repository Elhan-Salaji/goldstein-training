/**
 * Meilensteine verwalten (#63). Rolle admin mit Zwei-Faktor-Anmeldung,
 * jede Änderung landet im Audit-Log.
 *
 * - GET/POST  /admin/milestones
 * - GET/PATCH /admin/milestones/:id   PATCH auch zum Aktivieren und Deaktivieren
 */
import {
  exerciseIdParamsSchema as idParamsSchema,
  milestoneCreateSchema,
  milestoneUpdateSchema,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database, type Transaction } from '../db/client.ts';
import { auditLog } from '../db/schema/index.ts';
import {
  checkRule,
  createMilestone,
  getMilestone,
  listMilestones,
  updateMilestone,
} from '../milestones/admin.ts';
import { fieldErrors, parseOr400, pgErrorCode } from './validation.ts';

const NOT_FOUND = { error: 'Meilenstein nicht gefunden' };
const PG_UNIQUE_VIOLATION = '23505';

export interface AdminMilestoneRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

const audit = (tx: Transaction, actorId: string, action: string, id: string, fields: string[]) =>
  tx.insert(auditLog).values({
    actorId,
    action,
    targetType: 'milestone',
    targetId: id,
    meta: { fields },
  });

export function adminMilestoneRoutes(
  app: FastifyInstance,
  { db }: AdminMilestoneRouteOptions,
): void {
  const admin = { preHandler: app.requireUser({ role: 'admin' }) };

  app.get('/admin/milestones', admin, (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listMilestones(tx));
  });

  app.get('/admin/milestones/:id', admin, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) => getMilestone(tx, params.id));
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.post('/admin/milestones', admin, async (request, reply) => {
    const input = parseOr400(milestoneCreateSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    try {
      const result = await asUser(db, me, async (tx) => {
        const errors = await checkRule(tx, input.rule);
        if (errors.length > 0) return { errors };
        const id = await createMilestone(tx, input);
        await audit(tx, me, 'milestone.create', id, Object.keys(input));
        return { milestone: await getMilestone(tx, id) };
      });
      if ('errors' in result) return fieldErrors(reply, result.errors);
      return reply.code(201).send(result.milestone);
    } catch (error) {
      if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
        return fieldErrors(reply, [{ field: 'key', message: 'Diesen Schlüssel gibt es schon.' }]);
      }
      throw error;
    }
  });

  app.patch('/admin/milestones/:id', admin, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(milestoneUpdateSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const errors = await checkRule(tx, input.rule);
      if (errors.length > 0) return { errors };
      if (!(await updateMilestone(tx, params.id, input))) return { missing: true };
      await audit(tx, me, 'milestone.update', params.id, Object.keys(input));
      return { milestone: await getMilestone(tx, params.id) };
    });
    if ('errors' in result) return fieldErrors(reply, result.errors);
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    return result.milestone;
  });
}
