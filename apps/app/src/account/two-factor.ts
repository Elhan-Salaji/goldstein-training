/**
 * Ablauf des zweiten Anmeldeschritts (Code aus der App oder Ersatzcode): was
 * sich absenden lässt und wohin eine Fehlermeldung gehört. Ohne React, damit es
 * sich testen lässt.
 */

export type CodeKind = 'totp' | 'backup';

export const VERIFY_PATHS: Record<CodeKind, string> = {
  totp: '/api/auth/two-factor/verify-totp',
  backup: '/api/auth/two-factor/verify-backup-code',
};

/** Nur Ziffern, höchstens sechs: So passt auch eingefügtes „123 456“. */
export const totpInput = (text: string): string => text.replace(/\D/g, '').slice(0, 6);

/** Die API vergleicht genau (`abcde-12345`): Leerzeichen weg, fehlenden Strich setzen. */
export function backupCode(text: string): string {
  const compact = text.replace(/\s/g, '');
  return /^[A-Za-z0-9]{10}$/.test(compact) ? `${compact.slice(0, 5)}-${compact.slice(5)}` : compact;
}

/** Warum sich die Eingabe noch nicht absenden lässt, oder null. */
export function codeProblem(kind: CodeKind, text: string): string | null {
  if (kind === 'totp') {
    return /^\d{6}$/.test(text) ? null : 'Bitte gib alle sechs Ziffern ein.';
  }
  return /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/.test(backupCode(text))
    ? null
    : 'Bitte gib den ganzen Ersatzcode ein (zehn Zeichen).';
}

export interface VerifyFailure {
  /** `restart`: zurück zum ersten Schritt, der Vorgang ist verbraucht. */
  where: 'restart' | 'field' | 'form';
  message: string;
}

/** Der Vorgang hinter dem Zwischen-Cookie ist abgelaufen oder verbraucht. */
const OVER = new Set(['INVALID_TWO_FACTOR_COOKIE', 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE']);
const WRONG = new Set(['INVALID_CODE', 'INVALID_BACKUP_CODE']);

export function verifyFailure(error: {
  status?: number;
  code?: string | undefined;
  message: string;
}): VerifyFailure {
  const code = error.code ?? '';
  if (OVER.has(code)) return { where: 'restart', message: error.message };
  if (WRONG.has(code)) return { where: 'field', message: error.message };
  if (error.status === 429 && code === '') {
    // Better Auth lässt drei Versuche je zehn Sekunden zu.
    return {
      where: 'form',
      message: 'Zu viele Versuche. Bitte warte zehn Sekunden und versuch es noch einmal.',
    };
  }
  return { where: 'form', message: error.message };
}
