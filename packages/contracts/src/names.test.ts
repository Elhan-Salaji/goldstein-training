import { describe, expect, it } from 'vitest';
import { NAME_MESSAGE, userNameSchema } from './names.ts';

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
    'Max ❤️',
    '🏳️\u200d🌈 Kim',
    '👩🏽\u200d🚀',
    'علی\u200cرضا',
    'ශ්\u200dරී',
    'प्रिया शर्मा',
    'Jose\u0301 Ruiz',
    'Version 2.0',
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
    'boese\u034f.de',
    'boese.\u034fde',
    '\u3164',
    'Anna\u3164',
    'An\u200dna',
    'Anna\u200c',
    'boese\u00ad.de',
    'boese\ufe0f.de',
    'boese\u{e0100}.de',
    'evil.भारत',
    'भारत.evil',
    'boese😀.de',
    'boese❤️.de',
    '192.168.0.1',
    'Ruf 10.0.0.1 an',
    '１９２．１６８．０．１',
    'Dr.Meier',
    '\u2800',
    'Anna\u2800',
    '...',
    '-',
    '\u0301',
    'Tom / Tina',
  ])('lehnt %j ab', (name) => {
    expect(ok(name)).toBe(false);
  });

  it('zeigt in der Meldung den Weg', () => {
    expect(NAME_MESSAGE).toContain('Nach einem Punkt bitte ein Leerzeichen.');
    expect(NAME_MESSAGE).toContain('Statt eines Schrägstrichs schreib „und“.');
  });

  it('entfernt Leerzeichen am Rand', () => {
    expect(userNameSchema.parse('  Anna  ')).toBe('Anna');
  });
});
