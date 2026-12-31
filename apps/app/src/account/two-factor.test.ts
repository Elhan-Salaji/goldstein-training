import { describe, expect, it } from 'vitest';
import { backupCode, codeProblem, totpInput, verifyFailure } from './two-factor.ts';

describe('Zweiter Anmeldeschritt', () => {
  it('nimmt eingefügte Codes mit Leerzeichen an und lässt nur sechs Ziffern durch', () => {
    expect(totpInput('123 456')).toBe('123456');
    expect(totpInput('12a4567890')).toBe('124567');
    expect(codeProblem('totp', '12345')).toBe('Bitte gib alle sechs Ziffern ein.');
    expect(codeProblem('totp', '123456')).toBeNull();
  });

  it('ergänzt beim Ersatzcode den Strich und verlangt die volle Länge', () => {
    expect(backupCode(' abCDe12345 ')).toBe('abCDe-12345');
    expect(backupCode('abCDe-12345')).toBe('abCDe-12345');
    expect(codeProblem('backup', 'abCDe12345')).toBeNull();
    expect(codeProblem('backup', 'abCDe')).toMatch(/ganzen Ersatzcode/);
  });

  it('ordnet Fehler dem Feld, dem Formular oder dem Neustart zu', () => {
    const at = (code: string | undefined, status: number) =>
      verifyFailure({ status, code, message: 'M' }).where;
    expect(at('INVALID_CODE', 401)).toBe('field');
    expect(at('INVALID_BACKUP_CODE', 401)).toBe('field');
    expect(at('INVALID_TWO_FACTOR_COOKIE', 401)).toBe('restart');
    expect(at('TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE', 400)).toBe('restart');
    expect(at('ACCOUNT_TEMPORARILY_LOCKED', 429)).toBe('form');
    expect(verifyFailure({ status: 429, message: 'M' }).message).toMatch(/zehn Sekunden/);
    expect(verifyFailure({ status: 0, message: 'Keine Verbindung.' })).toEqual({
      where: 'form',
      message: 'Keine Verbindung.',
    });
  });
});
