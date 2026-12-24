import { CONTACT_MESSAGES } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { checkRequest } from '../src/components/forms/contact-validation.ts';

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
