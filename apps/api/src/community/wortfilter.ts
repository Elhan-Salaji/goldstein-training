/**
 * Wortfilter für alles, was andere in der Community lesen (App-Store-Richtlinie
 * 1.2). Profil und Kommentare lehnt die API beim Schreiben ab, Workout-Titel und
 * Übungsnamen ersetzt sie erst bei der Ausgabe, damit der Offline-Sync nie an
 * einem Wort hängen bleibt. Die Liste steht in wortliste.ts.
 */
import {
  HARMLOSE_TEILE,
  HARMLOSE_WENDUNGEN,
  HARMLOSE_WOERTER,
  STAEMME,
  WOERTER,
} from './wortliste.ts';

export const MASKE = '***';

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

/**
 * Klein, ohne Akzente, Umlautpunkte und unsichtbare Zeichen. NFKD zuerst: Fette
 * oder breite Großbuchstaben („𝐅“) kennen sonst keine Kleinschreibung.
 */
function fold(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i');
}

const table = (pairs: [string, string][]): Record<string, string> =>
  Object.fromEntries(
    pairs.flatMap(([from, to]) => [...from].map((char, index) => [char, to.charAt(index)])),
  );

/** Kapitälchen sind lateinische Buchstaben, sie gelten immer. */
const SMALL_CAPS = table([['ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ', 'abcdefghijklmnoprstuvwyz']]);
/** Kyrillische und griechische Doppelgänger. */
const LOOKALIKES = table([
  ['аеорсухіѕјкмтнв', 'aeopcyxisjkmthb'],
  ['αοεικρτυνχ', 'aoeikptuvx'],
]);

const map = (text: string, chars: Record<string, string>) =>
  [...text].map((char) => chars[char] ?? char).join('');

/**
 * Doppelgänger nur in Wörtern, die auch lateinische Buchstaben haben („аrsch“).
 * Rein kyrillische oder griechische Texte bleiben, wie sie sind.
 */
function unmix(chunk: string): string {
  const latin = map(chunk, SMALL_CAPS);
  return /[a-z]/.test(latin) ? map(latin, LOOKALIKES) : latin;
}

/**
 * Höchstens drei gleiche Zeichen in Folge, mehr verlangt kein Eintrag. Ohne die
 * Kürzung probiert ein Muster wie „r{1,} ?r{1,}“ alle Aufteilungen einer langen
 * Folge durch, und ein Kommentar hielte die API sekundenlang auf.
 */
const squeeze = (text: string) => text.replace(/(.)\1{3,}/gsu, '$1$1$1');

/** Beide Schreibweisen eines Eintrags mit Umlaut: „ärsche“ → „arsche“, „aersche“. */
function spellings(entry: string): string[] {
  const transcribed = entry.replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue');
  return [...new Set([fold(entry), fold(transcribed)])];
}

/** Jeder Buchstabe mindestens so oft wie im Eintrag: „Niger“ trifft „nigger“ nicht. */
function pattern(entry: string): string {
  return entry
    .split(' ')
    .map((word) =>
      (word.match(/(.)\1*/gu) ?? [])
        .map((run) => `${run.charAt(0)}{${String(run.length)},}`)
        .join(''),
    )
    .join(' ?');
}

const alternatives = (entries: readonly string[]) =>
  entries.flatMap(spellings).map(pattern).join('|');

const WORD = new RegExp(`^(?:${alternatives(WOERTER)})$`, 'u');
const STEM = new RegExp(alternatives(STAEMME), 'u');
const PHRASE = new RegExp(
  `(?<![^ ])(?:${alternatives(WOERTER.filter((entry) => entry.includes(' ')))})(?![^ ])`,
  'u',
);
/** In gesperrt geschriebenen Buchstaben auch mitten in der Folge, ab vier Zeichen. */
const SPACED = new RegExp(alternatives(WOERTER.filter((entry) => entry.length >= 4)), 'u');

const HARMLESS = new Set(HARMLOSE_WOERTER);
const HARMLESS_PARTS = new RegExp(HARMLOSE_TEILE.join('|'), 'gu');
const HARMLESS_PHRASES = new RegExp(
  `(?<![^ ])(?:${HARMLOSE_WENDUNGEN.flatMap(spellings).join('|')})`,
  'gu',
);

function hit(word: string): boolean {
  const short = squeeze(word);
  return (
    !HARMLESS.has(short) && (WORD.test(short) || STEM.test(short.replace(HARMLESS_PARTS, '-')))
  );
}

/** Zeichenersetzungen auflösen. Reine Zahlen („100“) bleiben Zahlen. */
const unleet = (part: string) =>
  /^\d+$/.test(part) ? part : part.replace(/[013457@$]/g, (char) => LEET[char] ?? char);

/**
 * Lesarten eines Worts: „hure99“ und „@arsch“ auch ohne Ziffern und @ am Rand.
 * Mit (?<!\d), sonst wächst der Aufwand bei langen Ziffernfolgen quadratisch.
 */
const readings = (part: string) => [unleet(part), unleet(part.replace(/^[\d@]+|(?<!\d)\d+$/g, ''))];

export function isOffensive(text: string): boolean {
  // ! und | stehen nur zwischen Buchstaben für ein i, sonst sind es Satzzeichen.
  const chunks = fold(text)
    .replace(/(?<=[\p{L}\d@$])[!|](?=[\p{L}\d@$])/gu, 'i')
    .split(/\s+/u)
    .map(unmix)
    .map((chunk) => chunk.split(/[^\p{L}\d@$]+/u).filter((part) => part !== ''));

  for (const parts of chunks) {
    // „a.r.s.c.h“, „arsch-loch“: einzeln und ohne die Trennzeichen.
    const candidates = parts.length > 1 ? [...parts, parts.join('')] : parts;
    if (candidates.some((part) => readings(part).some(hit))) return true;
  }

  const words = chunks.flat().map(unleet);
  if (PHRASE.test(squeeze(words.join(' ')).replace(HARMLESS_PHRASES, ''))) return true;

  // „f o t z e“: mindestens drei einzelne Zeichen hintereinander.
  const runs = words
    .map((word) => (word.length === 1 ? word : ' '))
    .join('')
    .split(/ +/);
  return runs.some((run) => run.length >= 3 && (hit(run) || SPACED.test(squeeze(run))));
}

/** Für die Ausgabe: der ganze Text oder die Maske. */
export const censored = (text: string): string => (isOffensive(text) ? MASKE : text);
