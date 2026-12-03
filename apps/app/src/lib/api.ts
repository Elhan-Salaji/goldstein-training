/**
 * Zugriff auf die API. Im Web trägt das Sitzungs-Cookie (HttpOnly) die
 * Anmeldung, JavaScript sieht es nie (ADR 0006).
 */

export const API_URL = process.env['EXPO_PUBLIC_API_URL'] ?? 'http://localhost:3000';

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: FieldError[] = [],
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** Fehlercodes von Better Auth, die Texte dort sind englisch. */
const AUTH_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_PASSWORD: 'Das Passwort stimmt nicht.',
  EMAIL_NOT_VERIFIED: 'Bitte bestätige zuerst deine E-Mail-Adresse.',
  INVALID_CODE: 'Der Code stimmt nicht.',
  INVALID_TWO_FACTOR_COOKIE: 'Die Anmeldung ist abgelaufen. Bitte melde dich neu an.',
  TOO_MANY_ATTEMPTS: 'Zu viele Versuche. Bitte warte kurz.',
  SESSION_EXPIRED: 'Bitte melde dich neu an.',
};

const FALLBACK: Record<number, string> = {
  401: 'Bitte melde dich an.',
  403: 'Dafür fehlt dir die Berechtigung.',
  404: 'Nicht gefunden.',
  429: 'Zu viele Anfragen. Bitte warte kurz.',
};

export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'include' };
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(0, 'Die API ist nicht erreichbar.');
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    code?: string;
    message?: string;
    fields?: FieldError[];
  } | null;
  if (!response.ok) {
    const message =
      data?.error ??
      (data?.code === undefined ? undefined : AUTH_MESSAGES[data.code]) ??
      FALLBACK[response.status] ??
      data?.message ??
      'Unbekannter Fehler.';
    throw new ApiError(response.status, message, data?.fields ?? []);
  }
  return data as T;
}

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : 'Unbekannter Fehler.';
