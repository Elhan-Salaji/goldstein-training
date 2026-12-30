import { NAME_MESSAGE } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  appUrl,
  emailProblem,
  fieldOfProblem,
  fileNameFrom,
  nameProblem,
  passwordProblem,
} from './forms.ts';

describe('Konto-Formulare', () => {
  it('Passwort: Länge und Wiederholung', () => {
    expect(passwordProblem('kurz')).toMatch(/mindestens 12/);
    expect(passwordProblem('x'.repeat(129))).toMatch(/höchstens 128/);
    expect(passwordProblem('lange-passphrase', 'andere-passphrase')).toMatch(/stimmen nicht/);
    expect(passwordProblem('lange-passphrase', 'lange-passphrase')).toBeNull();
  });

  it('E-Mail grob prüfen', () => {
    expect(emailProblem('anna@example.org')).toBeNull();
    expect(emailProblem(' anna@example.org ')).toBeNull();
    expect(emailProblem('anna@')).not.toBeNull();
  });

  it('Dateiname nur übernehmen, wenn er harmlos ist', () => {
    expect(
      fileNameFrom('attachment; filename="goldstein-training-2026-12-03.json"', 'x.json'),
    ).toBe('goldstein-training-2026-12-03.json');
    expect(fileNameFrom('attachment; filename="../../boese"', 'x.json')).toBe('x.json');
    expect(fileNameFrom(null, 'x.csv')).toBe('x.csv');
  });

  it('App-Adresse mit und ohne /app', () => {
    expect(
      appUrl('/passwort-neu', { origin: 'https://goldsteinpt.de', pathname: '/app/anmelden' }),
    ).toBe('https://goldsteinpt.de/app/passwort-neu');
    expect(
      appUrl('/passwort-neu', { origin: 'http://localhost:8081', pathname: '/anmelden' }),
    ).toBe('http://localhost:8081/passwort-neu');
    // iOS und Android: keine Seitenadresse, Links führen in die Web-App.
    expect(appUrl('/passwort-neu', undefined, 'https://goldsteinpt.de/app/')).toBe(
      'https://goldsteinpt.de/app/passwort-neu',
    );
  });
});

describe('Meldung am Feld', () => {
  it('ordnet jede Prüfmeldung ihrem Feld zu', () => {
    expect(fieldOfProblem(emailProblem('x') ?? '')).toBe('email');
    expect(fieldOfProblem(passwordProblem('kurz') ?? '')).toBe('password');
    expect(fieldOfProblem(passwordProblem('x'.repeat(129)) ?? '')).toBe('password');
    expect(fieldOfProblem(passwordProblem('x'.repeat(12), 'y'.repeat(12)) ?? '')).toBe('repeat');
    expect(fieldOfProblem('Bitte gib einen Namen ein.')).toBe('name');
  });

  it('lässt andere Meldungen beim Formular', () => {
    expect(fieldOfProblem('E-Mail oder Passwort stimmt nicht.')).toBeNull();
    expect(fieldOfProblem('')).toBeNull();
  });

  it('Name: Meldung des Schemas, sie gehört ans Namensfeld', () => {
    expect(nameProblem('Anna Meier')).toBeNull();
    expect(nameProblem('Dr. Meier')).toBeNull();
    expect(nameProblem('Anna.Meier')).toBe(NAME_MESSAGE);
    expect(nameProblem('x'.repeat(61))).toBe(NAME_MESSAGE);
    expect(nameProblem('   ')).toBe('Bitte gib einen Namen ein.');
    expect(fieldOfProblem(NAME_MESSAGE)).toBe('name');
    expect(fieldOfProblem('Bitte gib einen Namen ein.')).toBe('name');
  });
});
