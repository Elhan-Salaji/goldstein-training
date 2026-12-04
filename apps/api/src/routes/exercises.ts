/**
 * Übungs-API (#42). Alle Routen verlangen eine Anmeldung, die Admin-Routen
 * zusätzlich die Rolle admin mit Zwei-Faktor-Anmeldung.
 *
 * - GET    /exercises              Liste und Suche
 * - GET    /exercises/:id          Details mit Lizenzangaben
 * - POST   /exercises              eigene Übung anlegen
 * - PATCH  /exercises/:id          eigene Übung ändern
 * - DELETE /exercises/:id          eigene Übung löschen (markiert)
 * - POST   /admin/exercises        gemeinsame Übung anlegen
 * - PATCH  /admin/exercises/:id    gemeinsame Übung ändern, aus- und einblenden
 * - GET    /master-data            Muskeln, Geräte, Kategorien
 */
import {
  adminExerciseUpdateSchema,
  exerciseCreateSchema,
  exerciseIdParamsSchema,
  exerciseListQuerySchema,
  exerciseUpdateSchema,
  MAX_OWN_EXERCISES,
} from '@gt/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CurrentUser } from '../auth/routes.ts';
import { asUser, type Database, type Transaction } from '../db/client.ts';
import { auditLog } from '../db/schema/index.ts';
import {
  countOwnExercises,
  createExercise,
  deleteOwnExercise,
  getExercise,
  listExercises,
  loadMasterData,
  setFavorite,
  updateExercise,
} from '../exercises/repository.ts';
import { parseOr400, PG_FOREIGN_KEY_VIOLATION, pgErrorCode } from './validation.ts';

const NOT_FOUND = { error: 'Übung nicht gefunden' };
const UNKNOWN_REFERENCE = { error: 'Unbekannter Muskel, Gerät oder unbekannte Kategorie.' };

export interface ExerciseRouteOptions {
  /** Verbindung als Rolle api. */
  db: Database;
}

/** Nach requireUser() ist currentUser gesetzt. */
function userOf(request: FastifyRequest): CurrentUser {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser;
}

async function audit(
  tx: Transaction,
  actorId: string,
  action: string,
  targetId: string,
  fields: string[],
): Promise<void> {
  await tx.insert(auditLog).values({
    actorId,
    action,
    targetType: 'exercise',
    targetId,
    meta: { fields },
  });
}

export function exerciseRoutes(app: FastifyInstance, { db }: ExerciseRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };
  const admin = { preHandler: app.requireUser({ role: 'admin' }) };

  /** Unbekannte Muskeln, Geräte oder Kategorien verletzen einen Fremdschlüssel: 400 statt 500. */
  const withReferenceCheck = async <T>(reply: FastifyReply, run: () => Promise<T>) => {
    try {
      return await run();
    } catch (error) {
      if (pgErrorCode(error) === PG_FOREIGN_KEY_VIOLATION) {
        return reply.code(400).send(UNKNOWN_REFERENCE);
      }
      throw error;
    }
  };

  app.get('/exercises', signedIn, async (request, reply) => {
    const query = parseOr400(exerciseListQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const user = userOf(request);
    return asUser(db, user.id, (tx) => listExercises(tx, user.id, query));
  });

  app.get('/exercises/:id', signedIn, async (request, reply) => {
    const params = parseOr400(exerciseIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const user = userOf(request);
    const found = await asUser(db, user.id, (tx) => getExercise(tx, user.id, params.id));
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.post('/exercises', signedIn, async (request, reply) => {
    const input = parseOr400(exerciseCreateSchema, request.body, reply);
    if (input === undefined) return reply;
    const user = userOf(request);
    return withReferenceCheck(reply, async () => {
      const created = await asUser(db, user.id, async (tx) => {
        if ((await countOwnExercises(tx, user.id)) >= MAX_OWN_EXERCISES) return null;
        const id = await createExercise(tx, input, { ownerId: user.id, source: 'user' });
        return getExercise(tx, user.id, id);
      });
      if (created === null) {
        return reply
          .code(409)
          .send({ error: `Du kannst höchstens ${MAX_OWN_EXERCISES} eigene Übungen anlegen.` });
      }
      return reply.code(201).send(created);
    });
  });

  app.patch('/exercises/:id', signedIn, async (request, reply) => {
    const params = parseOr400(exerciseIdParamsSchema, request.params, reply);
    const input = params && parseOr400(exerciseUpdateSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const user = userOf(request);
    return withReferenceCheck(reply, async () => {
      const updated = await asUser(db, user.id, async (tx) =>
        (await updateExercise(tx, params.id, input, { kind: 'own', userId: user.id }))
          ? getExercise(tx, user.id, params.id)
          : null,
      );
      return updated ?? reply.code(404).send(NOT_FOUND);
    });
  });

  app.delete('/exercises/:id', signedIn, async (request, reply) => {
    const params = parseOr400(exerciseIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const user = userOf(request);
    const deleted = await asUser(db, user.id, (tx) => deleteOwnExercise(tx, user.id, params.id));
    return deleted ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });

  for (const [method, on] of [
    ['PUT', true],
    ['DELETE', false],
  ] as const) {
    app.route({
      method,
      url: '/exercises/:id/favorite',
      ...signedIn,
      handler: async (request, reply) => {
        const params = parseOr400(exerciseIdParamsSchema, request.params, reply);
        if (params === undefined) return reply;
        const user = userOf(request);
        const done = await asUser(db, user.id, (tx) => setFavorite(tx, user.id, params.id, on));
        return done ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
      },
    });
  }

  app.post('/admin/exercises', admin, async (request, reply) => {
    const input = parseOr400(exerciseCreateSchema, request.body, reply);
    if (input === undefined) return reply;
    const user = userOf(request);
    return withReferenceCheck(reply, async () => {
      const created = await asUser(db, user.id, async (tx) => {
        const id = await createExercise(tx, input, { ownerId: null, source: 'admin' });
        await audit(tx, user.id, 'exercise.create', id, Object.keys(input));
        return getExercise(tx, user.id, id);
      });
      return reply.code(201).send(created);
    });
  });

  app.patch('/admin/exercises/:id', admin, async (request, reply) => {
    const params = parseOr400(exerciseIdParamsSchema, request.params, reply);
    const input = params && parseOr400(adminExerciseUpdateSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const user = userOf(request);
    return withReferenceCheck(reply, async () => {
      const updated = await asUser(db, user.id, async (tx) => {
        if (!(await updateExercise(tx, params.id, input, { kind: 'global' }))) return null;
        await audit(tx, user.id, 'exercise.update', params.id, Object.keys(input));
        return getExercise(tx, user.id, params.id);
      });
      return updated ?? reply.code(404).send(NOT_FOUND);
    });
  });

  app.get('/master-data', signedIn, async (request) => {
    const user = userOf(request);
    return asUser(db, user.id, (tx) => loadMasterData(tx));
  });
}
