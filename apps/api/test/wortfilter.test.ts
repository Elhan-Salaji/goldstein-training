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
    'fick dir ins Knie',
    'Drecksaugesicht',
    'du Drecksaugeburt',
    'Drecksaugöre',
    'fick deine Mutter',
    'Fick deinen Trainer',
    'f1ck de1ne',
    // Die Ausnahmen öffnen keine Lücke
    'du Drecksau',
    'duDrecksau',
    'Sieg Heil',
    'Sieg heil und weiter',
    'Ausländer raus!',
    'Ausländer raus aus Deutschland',
    // Fette Großbuchstaben, Kapitälchen, kyrillische und griechische Doppelgänger
    '𝐅𝐔𝐂𝐊',
    '𝗙𝗨𝗖𝗞',
    'ꜰᴜᴄᴋ',
    'аrschloch',
    'fоtze',
    'fοtze',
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
    // Aus der Nachprüfung
    'Drecksaugen nervt',
    'Ich drecksauge nie',
    'Drecksaugrobi',
    'Drecksaugroboter',
    'Drecksauwetter',
    'Drecksauger',
    'Sieg, Heil und Segen',
    'Ausländer raus aus der Komfortzone',
    'Auslaender raus aus der Komfortzone',
    'Fick',
    // Aus der Abnahme: Vereine, Namen, Geräte
    '1. FCK',
    'Adolf Fick',
    'Jürgen Wank',
    'Kike García',
    'Fuk Lee',
    'Annal',
    'White Power Rack',
    'White-Power-Rack',
    // Vor- und Nachnamen: deutsch, türkisch, spanisch, englisch, vietnamesisch
    'Thomas Müller',
    'Katharina Fischer',
    'Klaus Wichmann',
    'Bernd Ficker',
    'Sophie Assmann',
    'Lukas Arschavin',
    'Mehmet Yılmaz',
    'Ayşe Şahin',
    'Sıla Şık',
    'Göktuğ Göktürk',
    'Emre Çelik',
    'Piraye Amcaoğlu',
    'María González',
    'José Rodríguez',
    'Concha Núñez',
    'Javier Pichardo',
    'Emily Johnson',
    'Harry Hancock',
    'Peter Dickinson',
    'Sarah Cockburn',
    'Dick Van Dyke',
    'Nguyễn Văn An',
    'Trần Thị Bích',
    'Phạm Đức Dũng',
    'Lê Phúc',
    'Vũ Thị Cúc',
    'Đỗ Mỹ Linh',
    'Bùi Anh Tuấn',
    // Vereinskürzel
    'VfB Stuttgart',
    'FC St. Pauli',
    'BVB 09',
    'HSV',
    'TSG 1899',
    'F.C.K.',
    // Rein kyrillisch oder griechisch bleibt unberührt
    'Саша Петров',
    'Γιώργος',
    'Raps und Sex Pistols',
    '',
  ])('lässt %j durch', (text) => {
    expect(isOffensive(text)).toBe(false);
  });

  it('ersetzt nur, was anstößig ist', () => {
    expect(censored('Arschloch-Zirkel')).toBe(MASKE);
    expect(censored('Beine')).toBe('Beine');
  });

  // Höchstlängen: Nutzername, Anzeigename, Titel, Übungsname, Profiltext, Kommentar.
  describe.each([30, 60, 100, 120, 500, 2000])('bösartige Eingabe mit %i Zeichen', (length) => {
    const fill = (unit: string) => unit.repeat(length).slice(0, length);
    const head = Math.floor(length / 2);

    it.each([
      // Traf den Abgleich mit kubischem Aufwand: „ausländer raus“ ohne Ende.
      ['ausländer r…', `${'⒜'.repeat(head)}⒰⒮⒧⒜⒩⒟⒠${'⒭'.repeat(length)}`.slice(0, length)],
      ['ein Buchstabe', fill('a')],
      ['Sperrschrift', fill('a.')],
      ['Ziffern', `${fill('1').slice(1)}a`],
      ['Ziffern und Buchstaben', fill('1a')],
      ['Ausrufezeichen', `a${fill('!').slice(1)}`],
      ['Phrase ohne Ende', fill('sieg hei ')],
      ['Stamm ohne Ende', fill('hurensoh')],
      ['lange Zerlegung', fill('\uFDFA')],
    ])('%s unter 50 ms', (_name, text) => {
      const before = performance.now();
      isOffensive(text);
      expect(performance.now() - before).toBeLessThan(50);
    });
  });
});
