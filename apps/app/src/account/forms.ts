/**
 * Prüfungen und Hilfen für Registrierung, Passwort und Konto. Die API prüft
 * dasselbe noch einmal, hier geht es um schnelle Rückmeldung.
 */
import { NAME_MESSAGE, userNameSchema } from '@gt/contracts';

/** Meldung des gemeinsamen Schemas, das auch die API prüft, sonst null. */
export function nameProblem(name: string): string | null {
  return userNameSchema.safeParse(name).error?.issues[0]?.message ?? null;
}

/** Wie in der API (NIST SP 800-63B): Länge statt Zeichenregeln. */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

export function passwordProblem(password: string, repeat?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Das Passwort braucht mindestens ${String(MIN_PASSWORD_LENGTH)} Zeichen.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Das Passwort darf höchstens ${String(MAX_PASSWORD_LENGTH)} Zeichen haben.`;
  }
  if (repeat !== undefined && password !== repeat) return 'Die Passwörter stimmen nicht überein.';
  return null;
}

export function emailProblem(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? null
    : 'Bitte gib eine gültige E-Mail-Adresse ein.';
}

/** Dateiname aus Content-Disposition, sonst der Ersatzname. */
export function fileNameFrom(header: string | null, fallback: string): string {
  const match = /filename="([^"]+)"/.exec(header ?? '');
  const name = match?.[1];
  return name !== undefined && /^[\w.-]+$/.test(name) ? name : fallback;
}

/**
 * Adresse der Web-App für Links in Mails, wenn die App nativ läuft. Lokal der
 * Dev-Server, sonst goldsteinpt.de. Die API muss die Adresse als vertrauenswürdig kennen.
 */
export const WEB_APP_URL = process.env['EXPO_PUBLIC_WEB_URL'] ?? 'https://goldsteinpt.de/app';

/**
 * Adresse eines App-Screens für Links in Mails. Im Web läuft die App unter
 * /app (Export) oder an der Wurzel (Entwicklungsserver).
 */
export function appUrl(
  path: string,
  location: { origin: string; pathname: string } | undefined,
  /** Auf iOS und Android gibt es keine Seitenadresse, dann gilt die Web-App. */
  fallbackBase = WEB_APP_URL,
): string {
  if (location === undefined) return `${fallbackBase.replace(/\/$/, '')}${path}`;
  const base = /^\/app(\/|$)/.test(location.pathname) ? '/app' : '';
  return `${location.origin}${base}${path}`;
}

/** Adresse der aktuellen Seite im Browser, auf iOS und Android undefined. */
export const currentLocation = (): { origin: string; pathname: string } | undefined =>
  (globalThis as { location?: { origin: string; pathname: string } }).location;

export type FormField = 'name' | 'email' | 'password' | 'repeat' | 'code';

/**
 * Zu welchem Feld eine Meldung gehört, damit sie dort steht. Ändert nichts an
 * den Prüfungen; unbekannte Meldungen (null) stehen über dem Button.
 */
export function fieldOfProblem(message: string): FormField | null {
  if (message === NAME_MESSAGE || message === nameProblem('')) return 'name';
  if (message === 'Bitte gib eine gültige E-Mail-Adresse ein.') return 'email';
  if (message === 'Die Passwörter stimmen nicht überein.') return 'repeat';
  if (message.startsWith('Das Passwort braucht') || message.startsWith('Das Passwort darf')) {
    return 'password';
  }
  if (message === 'Der Code stimmt nicht.') return 'code';
  return null;
}
