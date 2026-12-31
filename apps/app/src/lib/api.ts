/**
 * Zugriff auf die API. Im Web trägt das Sitzungs-Cookie (HttpOnly) die
 * Anmeldung, JavaScript sieht es nie. Auf iOS und Android geht das Token aus
 * dem Keychain im Authorization-Header mit (ADR 0006).
 */
import { Platform } from 'react-native';
import { WEB_APP_URL } from '../account/forms.ts';
import { buildRequest, challengeCookie, issuedToken } from './request.ts';
import { clearSessionToken, saveSessionToken, sessionToken, usesToken } from './token.ts';

const CONFIGURED_API_URL = process.env['EXPO_PUBLIC_API_URL'] ?? 'http://localhost:3000';

/**
 * Im Android-Emulator ist localhost das Gerät selbst, der Rechner heißt
 * 10.0.2.2. Nur in der Entwicklung, gebaute Apps sprechen mit api.goldsteinpt.de.
 */
export const API_URL =
  __DEV__ && Platform.OS === 'android'
    ? CONFIGURED_API_URL.replace('//localhost', '//10.0.2.2')
    : CONFIGURED_API_URL;

export { ApiError, type FieldError } from './errors.ts';
import { ApiError, type FieldError, UNREACHABLE } from './errors.ts';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Fehlercodes von Better Auth, die Texte dort sind englisch. */
const AUTH_MESSAGES: Record<string, string> = {
  INVALID_EMAIL: 'Bitte gib eine gültige E-Mail-Adresse ein.',
  INVALID_EMAIL_OR_PASSWORD: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_PASSWORD: 'Das Passwort stimmt nicht.',
  EMAIL_NOT_VERIFIED: 'Bitte bestätige zuerst deine E-Mail-Adresse.',
  INVALID_CODE: 'Der Code stimmt nicht.',
  INVALID_BACKUP_CODE: 'Der Ersatzcode stimmt nicht oder ist schon verbraucht.',
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 'Zu viele falsche Codes. Bitte melde dich neu an.',
  ACCOUNT_TEMPORARILY_LOCKED:
    'Zu viele falsche Codes. Die Anmeldung ist für bis zu 15 Minuten gesperrt, versuch es danach noch einmal.',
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
  BANNED_USER: 'Dieses Konto ist gesperrt.',
  NOT_BANNED: 'Dieses Konto ist nicht gesperrt. Melde dich an, um es zu löschen.',
};

const FALLBACK: Record<number, string> = {
  401: 'Bitte melde dich an.',
  403: 'Dafür fehlt dir die Berechtigung.',
  404: 'Nicht gefunden.',
  429: 'Zu viele Anfragen. Bitte warte kurz.',
};

/**
 * Auf iOS und Android beantwortet die lokale API (offline/local-api.ts) die
 * Trainings-Routen. Sie gibt NOT_LOCAL zurück, wenn die Anfrage ans Netz soll.
 */
export type LocalHandler = (method: string, path: string, body?: unknown) => Promise<unknown>;
let localHandler: LocalHandler | null = null;
let notLocal: symbol | null = null;

export function setLocalHandler(handler: LocalHandler | null, marker: symbol | null = null): void {
  localHandler = handler;
  notLocal = marker;
}

export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  if (localHandler !== null) {
    const result = await localHandler(method, path, body);
    if (result !== notLocal) return result as T;
  }
  return network<T>(method, path, body);
}

/**
 * Zwischen Passwort und Code hält die API den Vorgang in einem Cookie. Die App
 * nimmt keine Cookies an (ADR 0006), also reicht sie dieses eine selbst weiter.
 * Es bleibt nur im Arbeitsspeicher und gilt nur für den zweiten Schritt.
 */
let challenge: string | null = null;
const SECOND_STEP = '/api/auth/two-factor/verify-';
const WEB_ORIGIN = /^https?:\/\/[^/]+/.exec(WEB_APP_URL)?.[0] ?? WEB_APP_URL;

/** Beim Abbrechen des zweiten Schritts: Das Zwischen-Cookie wird nicht mehr gebraucht. */
export function forgetChallenge(): void {
  challenge = null;
}

/** Anfrage direkt an die API, ohne lokale Antwort. */
export async function network<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (path === '/api/auth/sign-out') forgetChallenge();
  const pending = challenge !== null && path.startsWith(SECOND_STEP) ? challenge : null;
  // Wer sich gerade anmeldet, schickt nicht das Token eines anderen Kontos mit.
  const token = pending === null ? await sessionToken() : null;
  const init = buildRequest({
    method,
    body,
    token,
    native: usesToken,
    challenge: pending === null ? null : { cookie: pending, origin: WEB_ORIGIN },
  });
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  if (usesToken && path === '/api/auth/sign-in/email') {
    challenge = challengeCookie(response.headers);
  } else if (response.ok && path.startsWith(SECOND_STEP)) challenge = null;
  const issued = issuedToken(response.headers);
  if (issued !== null) await saveSessionToken(issued);
  const data = (response.status === 204 ? null : await response.json().catch(() => null)) as {
    error?: string;
    code?: string;
    message?: string;
    fields?: FieldError[];
  } | null;
  // Abgelaufenes oder widerrufenes Token nicht weiter mitschicken. Ein falscher
  // Code beim Einrichten von Zwei-Faktor kommt auch als 401, die Sitzung gilt weiter.
  if (response.status === 401 && token !== null && data?.code !== 'INVALID_CODE') {
    await clearSessionToken();
  }
  if (response.status === 204) return undefined as T;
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
