/**
 * OpenAPI-3.1-Beschreibung der API, erzeugt aus den Zod-Schemas in
 * @gt/contracts. Ein Test prüft, dass jede beschriebene Route existiert.
 *
 * GET /openapi.json
 */
import {
  featureFlagInputSchema,
  featureFlagSchema,
  featureKeyParamsSchema,
  commentInputSchema,
  commentSchema,
  communityWorkoutSchema,
  feedItemSchema,
  feedQuerySchema,
  followRequestSchema,
  personSchema,
  profileInputSchema,
  profileSchema,
  profileSearchQuerySchema,
  reportDecisionSchema,
  reportInputSchema,
  reportListQuerySchema,
  reportSchema,
  banSchema,
  userIdParamsSchema,
  visibilityInputSchema,
  feedbackInputSchema,
  feedbackSchema,
  trainerLinkSchema,
  trainerRequestSchema,
  syncPullQuerySchema,
  syncPullSchema,
  syncPushResultSchema,
  syncPushSchema,
  adminExerciseUpdateSchema,
  folderInputSchema,
  folderSchema,
  folderUpdateSchema,
  routineDetailSchema,
  routineInputSchema,
  routineMoveSchema,
  routineSummarySchema,
  adminMilestoneSchema,
  milestoneCreateSchema,
  milestoneUpdateSchema,
  bodyMeasurementInputSchema,
  bodyMeasurementQuerySchema,
  bodyMeasurementSchema,
  consentInputSchema,
  consentPurposeParamsSchema,
  consentSchema,
  calendarQuerySchema,
  exerciseStatsSchema,
  milestoneProgressSchema,
  monthStatsQuerySchema,
  monthStatsSchema,
  overviewStatsSchema,
  statRangeQuerySchema,
  calendarSchema,
  previousSetsQuerySchema,
  previousSetsSchema,
  workoutDetailSchema,
  workoutFinishResultSchema,
  workoutFinishSchema,
  workoutInputSchema,
  workoutListQuerySchema,
  workoutStartSchema,
  workoutSummarySchema,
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
  409: 'Konflikt (Obergrenze, laufendes oder beendetes Workout, vergebene ID)',
  429: 'Zu viele Anfragen',
};

const idParam = parameters(exerciseIdParamsSchema, 'path');
const userParam = parameters(userIdParamsSchema, 'path');
const done = { 204: { description: 'Erledigt' } };
const detail = { description: 'Übung', ...json(exerciseDetailSchema, 'output') };
const routine = { description: 'Routine', ...json(routineDetailSchema, 'output') };
const workout = { description: 'Workout', ...json(workoutDetailSchema, 'output') };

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
      '/routine-folders': {
        get: {
          summary: 'Eigene Ordner',
          responses: {
            200: { description: 'Ordner', ...json(z.array(folderSchema), 'output') },
            ...errors(401),
          },
        },
        post: {
          summary: 'Ordner anlegen',
          requestBody: { required: true, ...json(folderInputSchema, 'input') },
          responses: {
            201: { description: 'Ordner', ...json(folderSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/routine-folders/{id}': {
        patch: {
          summary: 'Ordner umbenennen oder umsortieren',
          parameters: idParam,
          requestBody: { required: true, ...json(folderUpdateSchema, 'input') },
          responses: {
            200: { description: 'Ordner', ...json(folderSchema, 'output') },
            ...errors(400, 401, 404),
          },
        },
        delete: {
          summary: 'Ordner löschen, Routinen bleiben ohne Ordner erhalten',
          parameters: idParam,
          responses: { 204: { description: 'Gelöscht' }, ...errors(400, 401, 404) },
        },
      },
      '/routines': {
        get: {
          summary: 'Eigene Routinen',
          responses: {
            200: { description: 'Routinen', ...json(z.array(routineSummarySchema), 'output') },
            ...errors(401),
          },
        },
        post: {
          summary: 'Routine anlegen',
          requestBody: { required: true, ...json(routineInputSchema, 'input') },
          responses: { 201: routine, ...errors(400, 401, 409) },
        },
      },
      '/routines/{id}': {
        get: {
          summary: 'Routine',
          parameters: idParam,
          responses: { 200: routine, ...errors(400, 401, 404) },
        },
        put: {
          summary: 'Routine als Ganzes ersetzen',
          parameters: idParam,
          requestBody: { required: true, ...json(routineInputSchema, 'input') },
          responses: { 200: routine, ...errors(400, 401, 404) },
        },
        delete: {
          summary: 'Routine löschen',
          parameters: idParam,
          responses: { 204: { description: 'Gelöscht' }, ...errors(400, 401, 404) },
        },
      },
      '/routines/{id}/folder': {
        patch: {
          summary: 'Routine in einen Ordner verschieben (null = ohne Ordner)',
          parameters: idParam,
          requestBody: { required: true, ...json(routineMoveSchema, 'input') },
          responses: { 204: { description: 'Verschoben' }, ...errors(400, 401, 404) },
        },
      },
      '/trainer-links': {
        get: {
          summary: 'Eigene Trainer-Verbindungen (als Kunde und als Trainer)',
          responses: {
            200: { description: 'Verbindungen', ...json(z.array(trainerLinkSchema), 'output') },
            ...errors(401),
          },
        },
        post: {
          summary: 'Trainer per E-Mail anfragen und Daten freigeben',
          requestBody: { required: true, ...json(trainerRequestSchema, 'input') },
          responses: {
            201: { description: 'Anfrage', ...json(trainerLinkSchema, 'output') },
            ...errors(400, 401, 409, 429),
          },
        },
      },
      '/trainer-links/{id}/end': {
        post: {
          summary: 'Verbindung beenden (Kunde widerruft damit die Freigabe)',
          parameters: idParam,
          responses: {
            200: { description: 'Beendet', ...json(trainerLinkSchema, 'output') },
            ...errors(401, 404, 409),
          },
        },
      },
      '/trainer-links/{id}/accept': {
        post: {
          summary: 'Anfrage annehmen (Trainer, Zwei-Faktor)',
          parameters: idParam,
          responses: {
            200: { description: 'Aktiv', ...json(trainerLinkSchema, 'output') },
            ...errors(401, 403, 404, 409),
          },
        },
      },
      '/trainer-links/{id}/decline': {
        post: {
          summary: 'Anfrage ablehnen (Trainer, Zwei-Faktor)',
          parameters: idParam,
          responses: {
            200: { description: 'Abgelehnt', ...json(trainerLinkSchema, 'output') },
            ...errors(401, 403, 404, 409),
          },
        },
      },
      '/workouts/{id}/feedback': {
        get: {
          summary: 'Feedback des Trainers zu einem Workout',
          parameters: idParam,
          responses: {
            200: { description: 'Feedback', ...json(z.array(feedbackSchema), 'output') },
            ...errors(401),
          },
        },
      },
      '/trainer/clients/{clientId}/workouts/{workoutId}/feedback': {
        post: {
          summary: 'Feedback zu einem Workout des Kunden (Trainer)',
          parameters: [
            {
              name: 'clientId',
              in: 'path',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
            {
              name: 'workoutId',
              in: 'path',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          requestBody: { required: true, ...json(feedbackInputSchema, 'input') },
          responses: {
            201: { description: 'Feedback', ...json(z.array(feedbackSchema), 'output') },
            ...errors(400, 401, 403, 404),
          },
        },
      },
      '/exercises/{id}/favorite': {
        put: {
          summary: 'Übung als Favorit markieren',
          parameters: idParam,
          responses: { ...done, ...errors(401, 404) },
        },
        delete: {
          summary: 'Favorit entfernen',
          parameters: idParam,
          responses: { ...done, ...errors(401, 404) },
        },
      },
      '/profile': {
        get: {
          summary: 'Eigenes Profil, null ohne Profil',
          responses: {
            200: { description: 'Profil', ...json(profileSchema.nullable(), 'output') },
            ...errors(401),
          },
        },
        put: {
          summary: 'Profil anlegen oder ändern (Nutzername eindeutig)',
          requestBody: { required: true, ...json(profileInputSchema, 'input') },
          responses: {
            200: { description: 'Profil', ...json(profileSchema, 'output') },
            ...errors(400, 401, 429),
          },
        },
      },
      '/profiles': {
        get: {
          summary: 'Profile suchen (Nutzername oder Anzeigename)',
          parameters: parameters(profileSearchQuerySchema, 'query'),
          responses: {
            200: { description: 'Treffer', ...json(z.array(personSchema), 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/profiles/{userId}': {
        get: {
          summary: 'Profil mit Zahlen und Beziehung',
          parameters: userParam,
          responses: {
            200: { description: 'Profil', ...json(profileSchema, 'output') },
            ...errors(401, 404),
          },
        },
      },
      '/profiles/{userId}/workouts': {
        get: {
          summary: 'Sichtbare Workouts einer Person',
          parameters: [...userParam, ...parameters(feedQuerySchema, 'query')],
          responses: {
            200: { description: 'Workouts', ...json(z.array(feedItemSchema), 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/followers': {
        get: {
          summary: 'Eigene Follower',
          responses: {
            200: { description: 'Follower', ...json(z.array(personSchema), 'output') },
            ...errors(401),
          },
        },
      },
      '/profiles/{userId}/follow': {
        post: {
          summary: 'Folgen (öffentlich sofort, sonst Anfrage)',
          parameters: userParam,
          responses: {
            200: {
              description: 'Status',
              ...json(z.object({ status: z.enum(['pending', 'accepted']) }), 'output'),
            },
            ...errors(401, 403, 404, 429),
          },
        },
        delete: {
          summary: 'Nicht mehr folgen oder Anfrage zurückziehen',
          parameters: userParam,
          responses: { ...done, ...errors(401) },
        },
      },
      '/profiles/{userId}/block': {
        post: {
          summary: 'Blockieren (entfernt Follows, Likes und Kommentare zwischen beiden)',
          parameters: userParam,
          responses: { ...done, ...errors(400, 401, 404, 429) },
        },
        delete: {
          summary: 'Blockierung aufheben',
          parameters: userParam,
          responses: { ...done, ...errors(401) },
        },
      },
      '/blocks': {
        get: {
          summary: 'Eigene Blockierungen',
          responses: {
            200: { description: 'Blockierte', ...json(z.array(personSchema), 'output') },
            ...errors(401),
          },
        },
      },
      '/follow-requests': {
        get: {
          summary: 'Offene Folge-Anfragen an mich',
          responses: {
            200: { description: 'Anfragen', ...json(z.array(followRequestSchema), 'output') },
            ...errors(401),
          },
        },
      },
      '/follow-requests/{userId}/accept': {
        post: {
          summary: 'Anfrage annehmen',
          parameters: userParam,
          responses: { ...done, ...errors(401, 404) },
        },
      },
      '/follow-requests/{userId}/decline': {
        post: {
          summary: 'Anfrage ablehnen',
          parameters: userParam,
          responses: { ...done, ...errors(401) },
        },
      },
      '/followers/{userId}': {
        delete: {
          summary: 'Follower entfernen',
          parameters: userParam,
          responses: { ...done, ...errors(401) },
        },
      },
      '/feed': {
        get: {
          summary: 'Eigene Workouts und die der Gefolgten, nach Sichtbarkeit',
          parameters: parameters(feedQuerySchema, 'query'),
          responses: {
            200: { description: 'Feed', ...json(z.array(feedItemSchema), 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/community/workouts/{id}': {
        get: {
          summary: 'Workout in der Community (ohne Notizen)',
          parameters: idParam,
          responses: {
            200: { description: 'Workout', ...json(communityWorkoutSchema, 'output') },
            ...errors(401, 404),
          },
        },
      },
      '/workouts/{id}/visibility': {
        put: {
          summary: 'Sichtbarkeit eines eigenen Workouts',
          parameters: idParam,
          requestBody: { required: true, ...json(visibilityInputSchema, 'input') },
          responses: {
            200: { description: 'Neue Sichtbarkeit', ...json(visibilityInputSchema, 'output') },
            ...errors(400, 401, 403, 404),
          },
        },
      },
      '/workouts/{id}/like': {
        put: {
          summary: 'Liken',
          parameters: idParam,
          responses: { ...done, ...errors(401, 403, 404, 429) },
        },
        delete: {
          summary: 'Like entfernen',
          parameters: idParam,
          responses: { ...done, ...errors(401) },
        },
      },
      '/workouts/{id}/comments': {
        get: {
          summary: 'Kommentare zu einem sichtbaren Workout',
          parameters: idParam,
          responses: {
            200: { description: 'Kommentare', ...json(z.array(commentSchema), 'output') },
            ...errors(401, 404),
          },
        },
        post: {
          summary: 'Kommentieren',
          parameters: idParam,
          requestBody: { required: true, ...json(commentInputSchema, 'input') },
          responses: {
            201: { description: 'Kommentar', ...json(commentSchema, 'output') },
            ...errors(400, 401, 403, 404, 429),
          },
        },
      },
      '/comments/{id}': {
        delete: {
          summary: 'Kommentar löschen (Autor, Eigentümer des Workouts, Admin)',
          parameters: idParam,
          responses: { ...done, ...errors(401, 404) },
        },
      },
      '/reports': {
        post: {
          summary: 'Workout, Kommentar oder Profil melden',
          requestBody: { required: true, ...json(reportInputSchema, 'input') },
          responses: {
            201: { description: 'Meldung', ...json(z.object({ id: z.uuid() }), 'output') },
            ...errors(400, 401, 404, 429),
          },
        },
      },
      '/admin/reports': {
        get: {
          summary: 'Meldungen (Admin, Zwei-Faktor)',
          parameters: parameters(reportListQuerySchema, 'query'),
          responses: {
            200: { description: 'Meldungen', ...json(z.array(reportSchema), 'output') },
            ...errors(401, 403),
          },
        },
      },
      '/admin/reports/{id}/decision': {
        post: {
          summary: 'Abweisen, Kommentar ausblenden oder Konto sperren',
          parameters: idParam,
          requestBody: { required: true, ...json(reportDecisionSchema, 'input') },
          responses: { ...done, ...errors(400, 401, 403, 404, 409) },
        },
      },
      '/admin/bans': {
        get: {
          summary: 'Gesperrte Konten',
          responses: {
            200: { description: 'Sperren', ...json(z.array(banSchema), 'output') },
            ...errors(401, 403),
          },
        },
      },
      '/admin/bans/{userId}': {
        delete: {
          summary: 'Sperre aufheben',
          parameters: userParam,
          responses: { ...done, ...errors(401, 403, 404) },
        },
      },
      '/sync/push': {
        post: {
          summary: 'Offline-Sync: Änderungen der App übernehmen (idempotent, Löschen gewinnt)',
          requestBody: { required: true, ...json(syncPushSchema, 'input') },
          responses: {
            200: { description: 'Ergebnis je Änderung', ...json(syncPushResultSchema, 'output') },
            ...errors(400, 401, 429),
          },
        },
      },
      '/sync/pull': {
        get: {
          summary: 'Offline-Sync: alles seit einem Stand, inklusive Löschungen',
          parameters: parameters(syncPullQuerySchema, 'query'),
          responses: {
            200: { description: 'Änderungen', ...json(syncPullSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/routines/{id}/copy': {
        post: {
          summary: 'Routine kopieren',
          parameters: idParam,
          responses: { 201: routine, ...errors(400, 401, 404) },
        },
      },
      '/workouts': {
        get: {
          summary: 'Abgeschlossene Workouts, neueste zuerst',
          parameters: parameters(workoutListQuerySchema, 'query'),
          responses: {
            200: { description: 'Workouts', ...json(z.array(workoutSummarySchema), 'output') },
            ...errors(400, 401),
          },
        },
        post: {
          summary: 'Workout starten (leer oder aus Routine), mit eigener ID idempotent',
          requestBody: { required: false, ...json(workoutStartSchema, 'input') },
          responses: {
            200: {
              description: 'Workout mit dieser ID gab es schon',
              ...json(workoutDetailSchema, 'output'),
            },
            201: workout,
            ...errors(400, 401, 409),
          },
        },
      },
      '/workouts/active': {
        get: {
          summary: 'Laufendes Workout',
          responses: {
            200: {
              description: 'Laufendes Workout oder null',
              ...json(z.object({ workout: workoutDetailSchema.nullable() }), 'output'),
            },
            ...errors(401),
          },
        },
      },
      '/workouts/calendar': {
        get: {
          summary: 'Trainingstage eines Monats (Berliner Zeit)',
          parameters: parameters(calendarQuerySchema, 'query'),
          responses: {
            200: { description: 'Kalender', ...json(calendarSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/workouts/{id}': {
        get: {
          summary: 'Workout mit Werten vom letzten Mal',
          parameters: idParam,
          responses: { 200: workout, ...errors(400, 401, 404) },
        },
        put: {
          summary: 'Workout als Ganzes ersetzen, Rekorde werden neu berechnet',
          parameters: idParam,
          requestBody: { required: true, ...json(workoutInputSchema, 'input') },
          responses: { 200: workout, ...errors(400, 401, 404, 409) },
        },
        delete: {
          summary: 'Workout löschen, Rekorde werden neu berechnet',
          parameters: idParam,
          responses: { 204: { description: 'Gelöscht' }, ...errors(400, 401, 404) },
        },
      },
      '/workouts/{id}/previous-sets': {
        get: {
          summary: 'Sätze einer Übung aus dem letzten abgeschlossenen Workout vor diesem',
          parameters: [...idParam, ...parameters(previousSetsQuerySchema, 'query')],
          responses: {
            200: { description: 'Sätze vom letzten Mal', ...json(previousSetsSchema, 'output') },
            ...errors(400, 401, 404),
          },
        },
      },
      '/workouts/{id}/finish': {
        post: {
          summary: 'Workout abschließen: neue Rekorde und Meilensteine',
          parameters: idParam,
          requestBody: { required: false, ...json(workoutFinishSchema, 'input') },
          responses: {
            200: { description: 'Ergebnis', ...json(workoutFinishResultSchema, 'output') },
            ...errors(400, 401, 404, 409),
          },
        },
      },
      '/stats/overview': {
        get: {
          summary: 'Summen, Wochen und Muskelverteilung im Zeitraum',
          parameters: parameters(statRangeQuerySchema, 'query'),
          responses: {
            200: { description: 'Übersicht', ...json(overviewStatsSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/stats/month': {
        get: {
          summary: 'Monatsüberblick: Summen, Vormonat, Sätze pro Muskelgruppe und Muskel',
          parameters: parameters(monthStatsQuerySchema, 'query'),
          responses: {
            200: { description: 'Monatsüberblick', ...json(monthStatsSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/stats/exercises/{id}': {
        get: {
          summary: 'Rekorde, Verlauf pro Workout und letzte Einheiten einer Übung',
          parameters: [...idParam, ...parameters(statRangeQuerySchema, 'query')],
          responses: {
            200: { description: 'Statistik der Übung', ...json(exerciseStatsSchema, 'output') },
            ...errors(400, 401, 404),
          },
        },
      },
      '/milestones': {
        get: {
          summary: 'Aktive Meilensteine mit Fortschritt',
          responses: {
            200: {
              description: 'Meilensteine',
              ...json(z.array(milestoneProgressSchema), 'output'),
            },
            ...errors(401),
          },
        },
      },
      '/account/export': {
        get: {
          summary: 'Alle eigenen Daten als JSON (Art. 15 und 20 DSGVO)',
          responses: {
            200: { description: 'Export als Datei', content: { 'application/json': {} } },
            ...errors(401),
          },
        },
      },
      '/account/export/workouts.csv': {
        get: {
          summary: 'Alle Sätze abgeschlossener Workouts als CSV',
          responses: {
            200: { description: 'CSV-Datei', content: { 'text/csv': {} } },
            ...errors(401),
          },
        },
      },
      '/consents': {
        get: {
          summary: 'Aktive Einwilligungen',
          responses: {
            200: { description: 'Einwilligungen', ...json(z.array(consentSchema), 'output') },
            ...errors(401),
          },
        },
        post: {
          summary: 'Einwilligung erteilen (derzeit health_data in der aktuellen Textversion)',
          requestBody: { required: true, ...json(consentInputSchema, 'input') },
          responses: {
            201: { description: 'Einwilligung', ...json(consentSchema, 'output') },
            ...errors(400, 401),
          },
        },
      },
      '/consents/{purpose}': {
        delete: {
          summary: 'Einwilligung widerrufen, bei health_data werden alle Körpermaße gelöscht',
          parameters: parameters(consentPurposeParamsSchema, 'path'),
          responses: {
            200: {
              description: 'Widerrufen',
              ...json(z.object({ deletedMeasurements: z.number().int() }), 'output'),
            },
            ...errors(400, 401, 404),
          },
        },
      },
      '/body-measurements': {
        get: {
          summary: 'Eigene Körpermaße, neueste zuerst',
          parameters: parameters(bodyMeasurementQuerySchema, 'query'),
          responses: {
            200: { description: 'Werte', ...json(z.array(bodyMeasurementSchema), 'output') },
            ...errors(400, 401),
          },
        },
        post: {
          summary:
            'Körpermaß speichern (nur mit Einwilligung health_data und eingeschalteten Körpermaßen)',
          requestBody: { required: true, ...json(bodyMeasurementInputSchema, 'input') },
          responses: {
            201: { description: 'Gespeichert', ...json(bodyMeasurementSchema, 'output') },
            ...errors(400, 401, 403, 404),
          },
        },
      },
      '/body-measurements/{id}': {
        delete: {
          summary: 'Körpermaß endgültig löschen',
          parameters: idParam,
          responses: { 204: { description: 'Gelöscht' }, ...errors(400, 401, 404) },
        },
      },
      '/admin/milestones': {
        get: {
          summary: 'Alle Meilensteine (Admin, 2FA)',
          responses: {
            200: { description: 'Meilensteine', ...json(z.array(adminMilestoneSchema), 'output') },
            ...errors(401, 403),
          },
        },
        post: {
          summary: 'Meilenstein anlegen (Admin, 2FA)',
          requestBody: { required: true, ...json(milestoneCreateSchema, 'input') },
          responses: {
            201: { description: 'Meilenstein', ...json(adminMilestoneSchema, 'output') },
            ...errors(400, 401, 403),
          },
        },
      },
      '/admin/features': {
        get: {
          summary: 'Schalter für Funktionen (Admin, 2FA)',
          responses: {
            200: { description: 'Schalter', ...json(z.array(featureFlagSchema), 'output') },
            ...errors(401, 403),
          },
        },
      },
      '/admin/features/{key}': {
        put: {
          summary: 'Funktion ein- oder ausschalten (Admin, 2FA, Audit-Log)',
          parameters: parameters(featureKeyParamsSchema, 'path'),
          requestBody: { required: true, ...json(featureFlagInputSchema, 'input') },
          responses: {
            200: { description: 'Schalter', ...json(featureFlagSchema, 'output') },
            ...errors(400, 401, 403, 404),
          },
        },
      },
      '/admin/milestones/{id}': {
        get: {
          summary: 'Meilenstein (Admin, 2FA)',
          parameters: idParam,
          responses: {
            200: { description: 'Meilenstein', ...json(adminMilestoneSchema, 'output') },
            ...errors(400, 401, 403, 404),
          },
        },
        patch: {
          summary: 'Meilenstein ändern, aktivieren oder deaktivieren (Admin, 2FA)',
          parameters: idParam,
          requestBody: { required: true, ...json(milestoneUpdateSchema, 'input') },
          responses: {
            200: { description: 'Meilenstein', ...json(adminMilestoneSchema, 'output') },
            ...errors(400, 401, 403, 404),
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
