import { describe, expect, it } from 'vitest';
import { censored, isOffensive, MASKE } from '../src/community/wortfilter.ts';

describe('Wortfilter', () => {
  it.each([
    // Deutsch, Englisch, Türkisch
    'Du Arschloch',
    'ihr Hurensöhne',
    'Kanaken raus',
    'fuck you',
    'stupid bitch',
    'orospu çocuğu',
    'SİKTİR git',
    'Yavşak',
    'amına koyayım',
    'gerizekali',
    // Groß/Klein, Umlaute, Akzente, Umschrift
    'ARSCHLOCH',
    'Ärsche',
    'Aersche',
    'Kümmeltürke',
    'Kuemmeltuerke',
    'Scheisskerl',
    'fötzé',
    // Zeichenersetzungen
    '4rschl0ch',
    '@rsch',
    'b!tch',
    'f1ck d1ch',
    'n1gg3r',
    // Wiederholte Buchstaben
    'Fotzeee',
    'fuuuuck',
    'Arrrrschloch',
    // Trennzeichen und unsichtbare Zeichen
    'a.r.s.c.h',
    'f o t z e',
    'F-U-C-K',
    'du a r s c h',
    'arsch_loch',
    'Arsch\u00adloch',
    // Mitten im Wort, mit Ziffern, als Wendung
    'DuArschloch',
    'hurensohn99',
    'slut2000',
    'xXfotzeXx',
    'Sieg Heil!',
    'siegheil',
    'kill   yourself',
    'Starker Satz, du Wichser!',
  ])('erkennt %j', (text) => {
    expect(isOffensive(text)).toBe(true);
  });

  it.each([
    'Skull Crusher',
    'Butt Kicks',
    'Analyse',
    'Analysis Day',
    'Hammer Curls',
    'Cossack Squat',
    'Snatch',
    'Clean & Jerk',
    'Assisted Pull-up',
    'Pec-Deck',
    'Bankdrücken LH',
    'Kreuzheben (Sumo)',
    'Face Pull 3x12',
    '100 kg x 5, 1:30 Pause',
    'Essen, Assen, Kassel und Wichsenstein',
    'Fickmühlen',
    'Scunthorpe und Sussex',
    'Niger und Nigeria',
    'Mose an der Mosel',
    'Hancock',
    'Sık sık antrenman',
    'Bir şey eksiktir',
    'Zigeunerschnitzel',
    'Du bist ein Ass!',
    'Schuhe, Uhren, Spaß',
    'Stark!',
    'Push!Pull',
    'A B C Zirkel',
    'anna_public',
    'Raps und Sex Pistols',
    '',
  ])('lässt %j durch', (text) => {
    expect(isOffensive(text)).toBe(false);
  });

  it('ersetzt nur, was anstößig ist', () => {
    expect(censored('Arschloch-Zirkel')).toBe(MASKE);
    expect(censored('Beine')).toBe('Beine');
  });

  it('bleibt bei langen Eingaben schnell', () => {
    const before = performance.now();
    for (const text of ['a'.repeat(2000), 'a '.repeat(1000), 'f.'.repeat(1000)]) isOffensive(text);
    expect(performance.now() - before).toBeLessThan(500);
  });
});
