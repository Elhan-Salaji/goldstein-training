import { CONTACT_MESSAGES } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { checkRequest, fieldMessage } from '../src/components/forms/contact-validation.ts';

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

const valid = { name: 'Erika Muster', telefon: '+49 711 123456', einwilligung: 'on' };

describe('Prüfung des Anfrageformulars', () => {
  it('meldet beim leeren Absenden jedes Pflichtfeld', () => {
    expect(checkRequest(form({}), 'erstgespraech')).toEqual({
      success: false,
      errors: {
        name: CONTACT_MESSAGES.required,
        telefon: CONTACT_MESSAGES.required,
        einwilligung: CONTACT_MESSAGES.consent,
      },
    });
  });

  it('verlangt beim Paket zusätzlich ein Trainingsziel', () => {
    expect(checkRequest(form(valid), 'paket')).toEqual({
      success: false,
      errors: { trainingsziel: CONTACT_MESSAGES.goal },
    });
  });

  it('lässt die E-Mail freiwillig, prüft aber eine angegebene', () => {
    expect(checkRequest(form(valid), 'erstgespraech').success).toBe(true);
    expect(checkRequest(form({ ...valid, email: 'kein-at' }), 'erstgespraech')).toEqual({
      success: false,
      errors: { email: CONTACT_MESSAGES.email },
    });
  });

  it('gibt bei gültiger Eingabe die Daten zum Senden zurück', () => {
    const result = checkRequest(form(valid), 'erstgespraech');
    expect(result.success && result.data).toMatchObject({
      form: 'erstgespraech',
      name: 'Erika Muster',
      einwilligung: true,
    });
  });
});

describe('Trainingsziel und eigene Texte', () => {
  it('meldet das Trainingsziel auch, wenn andere Felder ungültig sind', () => {
    const result = checkRequest(form({}), 'paket');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.trainingsziel).toBe(CONTACT_MESSAGES.goal);
  });

  it('zeigt eigene Texte, wenn nur der Browser ein Feld beanstandet', () => {
    const missing = { valid: false, valueMissing: true, typeMismatch: false };
    const mismatch = { valid: false, valueMissing: false, typeMismatch: true };
    expect(fieldMessage('trainingsziel', missing, undefined)).toBe(CONTACT_MESSAGES.goal);
    expect(fieldMessage('einwilligung', missing, undefined)).toBe(CONTACT_MESSAGES.consent);
    expect(fieldMessage('name', missing, undefined)).toBe(CONTACT_MESSAGES.required);
    expect(fieldMessage('email', mismatch, undefined)).toBe(CONTACT_MESSAGES.email);
  });
});
