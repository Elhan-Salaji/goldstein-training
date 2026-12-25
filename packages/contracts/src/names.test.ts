import { describe, expect, it } from 'vitest';
import { userNameSchema } from './names.ts';

const ok = (name: string) => userNameSchema.safeParse(name).success;

describe('Name', () => {
  it.each([
    'Anna',
    'Jürgen Groß-Müller',
    "Conor O'Brien",
    'Dr. Meier',
    'J. R. Ewing',
    'Sam Jr.',
    '👨\u200d👩\u200d👧 Familie',
    'x'.repeat(60),
  ])('erlaubt %j', (name) => {
    expect(ok(name)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'x'.repeat(61),
    'Anna\nBitte klicken',
    'Anna\u2028neu',
    'Anna\u0000',
    'Anna\u202egnp',
    'https://boese.example',
    'www.boese',
    'boese.de',
    'Gewinn auf boese.example abholen',
    'a/b',
    'a\\b',
    'boese．de',
    'boese。de',
    'a／b',
    'boese\u200d.de',
    'person@example.org',
  ])('lehnt %j ab', (name) => {
    expect(ok(name)).toBe(false);
  });

  it('entfernt Leerzeichen am Rand', () => {
    expect(userNameSchema.parse('  Anna  ')).toBe('Anna');
  });
});
