/**
 * Prüft Eingaben mit den Schemas aus @gt/contracts und antwortet bei Fehlern
 * einheitlich mit 400 und den betroffenen Feldern.
 */
import type { FastifyReply } from 'fastify';
import type * as z from 'zod';

export interface FieldError {
  field: string;
  message: string;
}

/** 400 mit Feldfehlern, die erst die Datenbank erkennt (z. B. Übung nicht sichtbar). */
export function fieldErrors(
  reply: FastifyReply,
  fields: FieldError[],
  error = 'Ungültige Eingabe',
): FastifyReply {
  return reply.code(400).send({ error, fields });
}

export function parseOr400<S extends z.ZodType>(
  schema: S,
  data: unknown,
  reply: FastifyReply,
): z.infer<S> | undefined {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  void reply.code(400).send({
    error: 'Ungültige Eingabe',
    fields: result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
  });
  return undefined;
}

/** Postgres-Fehlercode aus einem von Drizzle verpackten Fehler. */
export function pgErrorCode(error: unknown): string | undefined {
  const cause = (error as { cause?: { code?: unknown } }).cause;
  return typeof cause?.code === 'string' ? cause.code : undefined;
}

export const PG_FOREIGN_KEY_VIOLATION = '23503';
/** NUL in einem Text: Postgres speichert es nicht. */
export const PG_CHARACTER_NOT_IN_REPERTOIRE = '22021';
export const UNSTORABLE_TEXT = 'Der Text enthält ein Zeichen, das sich nicht speichern lässt.';
/** Von Rechten oder einer RLS-Policy abgelehnt. */
export const PG_INSUFFICIENT_PRIVILEGE = '42501';
