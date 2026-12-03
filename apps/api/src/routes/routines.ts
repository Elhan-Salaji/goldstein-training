/**
 * Routinen und Ordner (#56). Nur für angemeldete Nutzer, jeder sieht und
 * ändert nur seine eigenen.
 *
 * - GET/POST          /routine-folders
 * - PATCH/DELETE      /routine-folders/:id
 * - GET/POST          /routines
 * - GET/PUT/DELETE    /routines/:id        PUT ersetzt die ganze Routine
 * - PATCH             /routines/:id/folder in einen Ordner verschieben
 * - POST              /routines/:id/copy
 */
import {
  exerciseIdParamsSchema as idParamsSchema,
  folderInputSchema,
  folderUpdateSchema,
  routineInputSchema,
  routineMoveSchema,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database } from '../db/client.ts';
import {
  checkRoutine,
  copyRoutine,
  createFolder,
  createRoutine,
  deleteFolder,
  deleteRoutine,
  getRoutine,
  listFolders,
  listRoutines,
  moveRoutine,
  replaceRoutine,
  updateFolder,
} from '../training/routines.ts';
import { fieldErrors, parseOr400 } from './validation.ts';

const ROUTINE_NOT_FOUND = { error: 'Routine nicht gefunden' };
const FOLDER_NOT_FOUND = { error: 'Ordner nicht gefunden' };
/** Schutz vor Missbrauch, weit über dem, was jemand braucht. */
const MAX_ROUTINES = 500;

export interface RoutineRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

export function routineRoutes(app: FastifyInstance, { db }: RoutineRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };

  app.get('/routine-folders', signedIn, (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listFolders(tx, me));
  });

  app.post('/routine-folders', signedIn, async (request, reply) => {
    const input = parseOr400(folderInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    return reply.code(201).send(await asUser(db, me, (tx) => createFolder(tx, me, input)));
  });

  app.patch('/routine-folders/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(folderUpdateSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const folder = await asUser(db, me, (tx) => updateFolder(tx, me, params.id, input));
    return folder ?? reply.code(404).send(FOLDER_NOT_FOUND);
  });

  app.delete('/routine-folders/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const deleted = await asUser(db, me, (tx) => deleteFolder(tx, me, params.id));
    return deleted ? reply.code(204).send() : reply.code(404).send(FOLDER_NOT_FOUND);
  });

  app.get('/routines', signedIn, (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listRoutines(tx, me));
  });

  app.get('/routines/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) => getRoutine(tx, me, params.id));
    return found ?? reply.code(404).send(ROUTINE_NOT_FOUND);
  });

  app.post('/routines', signedIn, async (request, reply) => {
    const input = parseOr400(routineInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const errors = await checkRoutine(tx, me, input);
      if (errors.length > 0) return { errors };
      if ((await listRoutines(tx, me)).length >= MAX_ROUTINES) return { limit: true };
      return { routine: await getRoutine(tx, me, await createRoutine(tx, me, input)) };
    });
    if ('errors' in result) return fieldErrors(reply, result.errors);
    if ('limit' in result) {
      return reply.code(409).send({ error: `Höchstens ${String(MAX_ROUTINES)} Routinen.` });
    }
    return reply.code(201).send(result.routine);
  });

  app.put('/routines/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(routineInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const errors = await checkRoutine(tx, me, input);
      if (errors.length > 0) return { errors };
      if (!(await replaceRoutine(tx, me, params.id, input))) return { missing: true };
      return { routine: await getRoutine(tx, me, params.id) };
    });
    if ('errors' in result) return fieldErrors(reply, result.errors);
    if ('missing' in result) return reply.code(404).send(ROUTINE_NOT_FOUND);
    return result.routine;
  });

  app.patch('/routines/:id/folder', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(routineMoveSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      if (input.folderId !== null) {
        const folders = await listFolders(tx, me);
        if (!folders.some((folder) => folder.id === input.folderId)) return 'no-folder';
      }
      return (await moveRoutine(tx, me, params.id, input.folderId)) ? 'ok' : 'missing';
    });
    if (result === 'no-folder') {
      return fieldErrors(reply, [{ field: 'folderId', message: 'Ordner nicht gefunden.' }]);
    }
    return result === 'ok' ? reply.code(204).send() : reply.code(404).send(ROUTINE_NOT_FOUND);
  });

  app.delete('/routines/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const deleted = await asUser(db, me, (tx) => deleteRoutine(tx, me, params.id));
    return deleted ? reply.code(204).send() : reply.code(404).send(ROUTINE_NOT_FOUND);
  });

  app.post('/routines/:id/copy', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const copy = await asUser(db, me, async (tx) => {
      const id = await copyRoutine(tx, me, params.id);
      return id === null ? null : getRoutine(tx, me, id);
    });
    return copy === null ? reply.code(404).send(ROUTINE_NOT_FOUND) : reply.code(201).send(copy);
  });
}
