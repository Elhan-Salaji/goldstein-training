/**
 * Was ins Log darf. Alle Wege (Fastify, Better Auth, Mail, Aufräumen) bereinigen
 * hier: keine Codes aus Links, keine Abfrageparameter, keine Adressen.
 */
import { DrizzleQueryError } from 'drizzle-orm';

const CENSOR = '[entfernt]';
const MAX_DEPTH = 5;

/**
 * Nur der Pfad: Query-Werte loggen wir nie, so muss niemand eine Liste geheimer
 * Parameter pflegen (token, code, callbackURL). Im Pfad steht nur beim
 * Passwort-Reset ein Geheimnis: /api/auth/reset-password/<Code>.
 */
export function loggableUrl(url: string): string {
  const path = url.split('?', 1)[0] ?? '';
  return path.replace(/(reset-password\/).+/i, `$1${CENSOR}`);
}

/** Freitext aus Fehlern: Parameter, Query-Strings, Reset-Codes und Adressen entfernen. */
export function maskText(text: string): string {
  return (text.split(/\bparams:/, 1)[0] ?? '')
    .replace(/(reset-password[/:])[^\s"'?#]+/gi, `$1${CENSOR}`)
    .replace(/\?[^\s"']+/g, `?${CENSOR}`)
    .replace(/[^\s"'<>(),:;=]+@[^\s"'<>(),:;]+/g, CENSOR);
}

/** Nur die festen Kennungen von nodemailer, ohne Adressen und Antworten des Servers. */
export function smtpErrorFields(error: unknown) {
  const { code, command, responseCode } = error as Partial<
    Record<'code' | 'command' | 'responseCode', unknown>
  >;
  return { code, command, responseCode };
}

type Fields = Partial<
  Record<'code' | 'constraint' | 'severity' | 'statusCode' | 'command' | 'responseCode', unknown>
> & { body?: { code?: unknown } };

/** Fehler aus Drizzle oder PostgreSQL, auch verpackt in cause oder AggregateError. */
function fromDatabase(error: unknown, depth = 0): boolean {
  if (!(error instanceof Error) || depth > MAX_DEPTH) return false;
  if (error instanceof DrizzleQueryError || typeof (error as Fields).severity === 'string') {
    return true;
  }
  const nested: unknown[] = error instanceof AggregateError ? error.errors : [];
  return [error.cause, ...nested].some((inner) => fromDatabase(inner, depth + 1));
}

/** Aufrufstellen ohne die Meldung davor. Passt sie nicht zum Stack, lieber keiner. */
function frames(error: Error): string | undefined {
  const stack = error.stack ?? '';
  const start = stack.indexOf(error.message);
  if (start === -1) return undefined;
  return stack
    .slice(start + error.message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .join('\n');
}

function describe(error: unknown, depth: number, inDatabase: boolean): unknown {
  if (!(error instanceof Error)) return { type: typeof error };
  if (depth > MAX_DEPTH) return { type: error.constructor.name };
  // Meldungen von PostgreSQL wiederholen Werte, auch in verpackenden Fehlern.
  const redact = inDatabase || fromDatabase(error);
  const drizzle = error instanceof DrizzleQueryError;
  const fields = (drizzle ? (error.cause ?? {}) : error) as Fields;
  return {
    type: drizzle ? 'DrizzleQueryError' : error.constructor.name,
    message: redact ? undefined : maskText(error.message),
    // SQL mit Platzhaltern, die Werte stehen getrennt in params.
    query: drizzle ? error.query : undefined,
    code: fields.code ?? fields.body?.code,
    constraint: fields.constraint,
    statusCode: fields.statusCode,
    command: fields.command,
    responseCode: fields.responseCode,
    stack: frames(error),
    cause: error.cause === undefined ? undefined : describe(error.cause, depth + 1, redact),
    errors:
      error instanceof AggregateError
        ? error.errors.map((inner) => describe(inner, depth + 1, redact))
        : undefined,
  };
}

/** Feste Auswahl von Feldern statt des ganzen Fehlers. */
export function loggableError(error: unknown): unknown {
  return describe(error, 0, false);
}

/** Für Stellen ohne Request-Logger, im selben Format wie pino. */
export function logError(msg: string, error: unknown): void {
  const line = JSON.stringify({ level: 50, time: Date.now(), msg, err: loggableError(error) });
  process.stderr.write(`${line}\n`);
}

/**
 * Für die Option logger.log von Better Auth. Ohne sie schreibt die Bibliothek
 * Fehler samt Parametern auf die Konsole. Von den Zusätzen bleiben nur Fehler,
 * Objekte wie { email } fallen weg.
 */
export function authLog(level: string, message: unknown, ...args: unknown[]): void {
  const errors = [message, ...args].filter((value) => value instanceof Error);
  const line = JSON.stringify({
    level: level === 'error' ? 50 : 40,
    time: Date.now(),
    msg: `Better Auth: ${typeof message === 'string' ? maskText(message) : ''}`,
    err: errors.length === 0 ? undefined : errors.map(loggableError),
  });
  process.stderr.write(`${line}\n`);
}
