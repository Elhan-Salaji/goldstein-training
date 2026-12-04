/**
 * Zugriff auf die API. Im Web trägt das Sitzungs-Cookie (HttpOnly) die
 * Anmeldung, JavaScript sieht es nie. Auf iOS und Android geht das Token aus
 * dem Keychain im Authorization-Header mit (ADR 0006).
 */
import { buildRequest, issuedToken } from './request.ts';
import { clearSessionToken, saveSessionToken, sessionToken, usesToken } from './token.ts';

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
    /** Fehlercode von Better Auth, z. B. EMAIL_NOT_VERIFIED. */
    readonly code?: string,
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Fehlercodes von Better Auth, die Texte dort sind englisch. */
const AUTH_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_PASSWORD: 'Das Passwort stimmt nicht.',
  EMAIL_NOT_VERIFIED: 'Bitte bestätige zuerst deine E-Mail-Adresse.',
  INVALID_CODE: 'Der Code stimmt nicht.',
  INVALID_TWO_FACTOR_COOKIE: 'Die Anmeldung ist abgelaufen. Bitte melde dich neu an.',
  TOO_MANY_ATTEMPTS: 'Zu viele Versuche. Bitte warte kurz.',
  SESSION_EXPIRED: 'Bitte melde dich neu an.',
  PASSWORD_TOO_SHORT: 'Das Passwort braucht mindestens 12 Zeichen.',
  PASSWORD_TOO_LONG: 'Das Passwort darf höchstens 128 Zeichen haben.',
  PASSWORD_COMPROMISED:
    'Dieses Passwort ist in bekannten Datenlecks aufgetaucht. Bitte wähle ein anderes.',
  INVALID_TOKEN: 'Der Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.',
  CREDENTIAL_ACCOUNT_NOT_FOUND: 'Für dieses Konto gibt es kein Passwort.',
  FAILED_TO_DELETE_USER: 'Das Konto konnte nicht gelöscht werden. Bitte versuch es erneut.',
};

const FALLBACK: Record<number, string> = {
  401: 'Bitte melde dich an.',
  403: 'Dafür fehlt dir die Berechtigung.',
  404: 'Nicht gefunden.',
  429: 'Zu viele Anfragen. Bitte warte kurz.',
};

export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const token = await sessionToken();
  const init = buildRequest({ method, body, token, native: usesToken });
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(0, 'Die API ist nicht erreichbar.');
  }
  const issued = issuedToken(response.headers);
  if (issued !== null) await saveSessionToken(issued);
  // Abgelaufenes oder widerrufenes Token nicht weiter mitschicken.
  if (response.status === 401 && token !== null) await clearSessionToken();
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
    throw new ApiError(response.status, message, data?.fields ?? [], data?.code);
  }
  return data as T;
}

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : 'Unbekannter Fehler.';
