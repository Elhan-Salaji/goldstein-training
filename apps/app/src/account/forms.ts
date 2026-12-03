/**
 * Prüfungen und Hilfen für Registrierung, Passwort und Konto. Die API prüft
 * dasselbe noch einmal, hier geht es um schnelle Rückmeldung.
 */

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
 * Adresse eines App-Screens für Links in Mails. Im Web läuft die App unter
 * /app (Export) oder an der Wurzel (Entwicklungsserver).
 */
export function appUrl(path: string, location: { origin: string; pathname: string }): string {
  const base = /^\/app(\/|$)/.test(location.pathname) ? '/app' : '';
  return `${location.origin}${base}${path}`;
}
