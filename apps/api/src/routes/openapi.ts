/**
 * OpenAPI-3.1-Beschreibung der API, erzeugt aus den Zod-Schemas in
 * @gt/contracts. Ein Test prüft, dass jede beschriebene Route existiert.
 *
 * GET /openapi.json
 */
import {
  adminExerciseUpdateSchema,
  errorSchema,
  exerciseCreateSchema,
  exerciseDetailSchema,
  exerciseIdParamsSchema,
  exerciseListQuerySchema,
  exerciseListSchema,
  exerciseUpdateSchema,
  masterDataSchema,
} from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import * as z from 'zod';

type JsonSchema = Record<string, unknown>;

/** JSON Schema 2020-12, wie OpenAPI 3.1 es erwartet. Refinements stehen nur im Code. */
function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const result: JsonSchema = { ...z.toJSONSchema(schema, { io, unrepresentable: 'any' }) };
  delete result['$schema'];
  return result;
}

function parameters(schema: z.ZodType, where: 'query' | 'path'): JsonSchema[] {
  const object = jsonSchema(schema, 'input') as {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  return Object.entries(object.properties ?? {}).map(([name, property]) => ({
    name,
    in: where,
    required: where === 'path' || (object.required ?? []).includes(name),
    schema: property,
  }));
}

const json = (schema: z.ZodType, io: 'input' | 'output') => ({
  content: { 'application/json': { schema: jsonSchema(schema, io) } },
});

const errors = (...codes: number[]) =>
  Object.fromEntries(
    codes.map((code) => [
      String(code),
      { description: ERROR_TEXT[code] ?? 'Fehler', ...json(errorSchema, 'output') },
    ]),
  );

const ERROR_TEXT: Record<number, string> = {
  400: 'Ungültige Eingabe',
  401: 'Nicht angemeldet',
  403: 'Keine Berechtigung oder Zwei-Faktor-Anmeldung fehlt',
  404: 'Nicht gefunden oder nicht sichtbar',
  409: 'Obergrenze erreicht',
};

const idParam = parameters(exerciseIdParamsSchema, 'path');
const detail = { description: 'Übung', ...json(exerciseDetailSchema, 'output') };

export function buildOpenApiDocument(): JsonSchema {
  return {
    openapi: '3.1.1',
    info: {
      title: 'Goldstein Training API',
      version: '0.1.0',
      description:
        'API für App, Web-App und Website. Anmeldung über Better Auth unter /api/auth/*.',
    },
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'gt.session_token' },
      },
    },
    security: [{ session: [] }],
    paths: {
      '/exercises': {
        get: {
          summary: 'Übungen auflisten und suchen',
          parameters: parameters(exerciseListQuerySchema, 'query'),
          responses: {
            200: { description: 'Seite der Liste', ...json(exerciseListSchema, 'output') },
            ...errors(400, 401),
          },
        },
        post: {
          summary: 'Eigene Übung anlegen',
          requestBody: { required: true, ...json(exerciseCreateSchema, 'input') },
          responses: { 201: detail, ...errors(400, 401, 409) },
        },
      },
      '/exercises/{id}': {
        get: {
          summary: 'Übung mit Lizenzangaben',
          parameters: idParam,
          responses: { 200: detail, ...errors(400, 401, 404) },
        },
        patch: {
          summary: 'Eigene Übung ändern',
          parameters: idParam,
          requestBody: { required: true, ...json(exerciseUpdateSchema, 'input') },
          responses: { 200: detail, ...errors(400, 401, 404) },
        },
        delete: {
          summary: 'Eigene Übung löschen',
          parameters: idParam,
          responses: { 204: { description: 'Gelöscht' }, ...errors(400, 401, 404) },
        },
      },
      '/admin/exercises': {
        post: {
          summary: 'Gemeinsame Übung anlegen (Admin)',
          requestBody: { required: true, ...json(exerciseCreateSchema, 'input') },
          responses: { 201: detail, ...errors(400, 401, 403) },
        },
      },
      '/admin/exercises/{id}': {
        patch: {
          summary: 'Gemeinsame Übung ändern, aus- oder einblenden (Admin)',
          parameters: idParam,
          requestBody: { required: true, ...json(adminExerciseUpdateSchema, 'input') },
          responses: { 200: detail, ...errors(400, 401, 403, 404) },
        },
      },
      '/media/{id}/{variant}': {
        get: {
          summary: 'Bild als WebP (full bis 1200 px, thumb bis 320 px), nur öffentliche Medien',
          security: [],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            {
              name: 'variant',
              in: 'path',
              required: true,
              schema: { type: 'string', enum: ['full', 'thumb'] },
            },
          ],
          responses: {
            200: {
              description: 'Bild',
              content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
            },
            ...errors(400, 404),
          },
        },
      },
      '/master-data': {
        get: {
          summary: 'Muskeln, Geräte und Kategorien',
          responses: {
            200: { description: 'Stammdaten', ...json(masterDataSchema, 'output') },
            ...errors(401),
          },
        },
      },
    },
  };
}

export function openApiRoutes(app: FastifyInstance): void {
  const document = buildOpenApiDocument();
  app.get('/openapi.json', () => document);
}
