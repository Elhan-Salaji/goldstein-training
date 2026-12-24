import { describe, expect, it } from 'vitest';
import { CONTACT_MESSAGES, contactRequestSchema } from './contact.ts';

const valid = {
  form: 'erstgespraech',
  name: 'Max Muster',
  telefon: '+49 170 1234567',
  email: '',
};

const issues = (input: unknown) => {
  const result = contactRequestSchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
};

describe('Anfrage Erstgespräch und Paket', () => {
  it('akzeptiert eine vollständige Anfrage', () => {
    expect(issues(valid)).toEqual([]);
    expect(issues({ ...valid, email: 'max@example.org' })).toEqual([]);
  });

  it('entfernt Leerzeichen am Rand', () => {
    const result = contactRequestSchema.parse({ ...valid, name: '  Max  ' });
    expect(result.name).toBe('Max');
  });

  it('verlangt Name und Telefon', () => {
    expect(issues({ ...valid, name: '   ' })).toEqual([`name: ${CONTACT_MESSAGES.required}`]);
    expect(issues({ ...valid, telefon: '' })).toContain(`telefon: ${CONTACT_MESSAGES.required}`);
  });

  it('verlangt keine Einwilligung und verwirft ein noch gesendetes altes Feld', () => {
    const result = contactRequestSchema.parse({ ...valid, einwilligung: false });
    expect(result).not.toHaveProperty('einwilligung');
  });

  it('lehnt ungültige Telefonnummern und E-Mail-Adressen ab', () => {
    expect(issues({ ...valid, telefon: 'abc' })).toContain(`telefon: ${CONTACT_MESSAGES.phone}`);
    expect(issues({ ...valid, telefon: '12-34' })).toEqual([`telefon: ${CONTACT_MESSAGES.phone}`]);
    expect(issues({ ...valid, email: 'kein-at' })).toEqual([`email: ${CONTACT_MESSAGES.email}`]);
  });

  it('verlangt beim Paket ein Trainingsziel aus der Liste', () => {
    const paket = { ...valid, form: 'paket' };
    expect(issues(paket)).toEqual([`trainingsziel: ${CONTACT_MESSAGES.goal}`]);
    expect(issues({ ...paket, trainingsziel: 'Yoga' })).toEqual([
      `trainingsziel: ${CONTACT_MESSAGES.goal}`,
    ]);
    expect(issues({ ...paket, trainingsziel: 'Muskelaufbau' })).toEqual([]);
  });

  it('lehnt das gestrichene Trainingsziel Schmerzreduktion ab', () => {
    expect(issues({ ...valid, form: 'paket', trainingsziel: 'Schmerzreduktion' })).toEqual([
      `trainingsziel: ${CONTACT_MESSAGES.goal}`,
    ]);
  });

  it('begrenzt die Länge', () => {
    expect(issues({ ...valid, name: 'x'.repeat(101) })).toHaveLength(1);
  });
});
