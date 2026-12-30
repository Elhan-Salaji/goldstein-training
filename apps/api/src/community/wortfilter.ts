/**
 * Wortfilter für alles, was andere in der Community lesen (App-Store-Richtlinie
 * 1.2). Profil und Kommentare lehnt die API beim Schreiben ab, Workout-Titel und
 * Übungsnamen ersetzt sie erst bei der Ausgabe, damit der Offline-Sync nie an
 * einem Wort hängen bleibt. Die Liste steht in wortliste.ts.
 */
import { STAEMME, WOERTER } from './wortliste.ts';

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

/** Klein, ohne Akzente, Umlautpunkte und unsichtbare Zeichen. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i');
}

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

const hit = (word: string) => WORD.test(word) || STEM.test(word);

/** Zeichenersetzungen auflösen. Reine Zahlen („100“) bleiben Zahlen. */
const unleet = (part: string) =>
  /^\d+$/.test(part) ? part : part.replace(/[013457@$]/g, (char) => LEET[char] ?? char);

/** Lesarten eines Worts: „hure99“ und „@arsch“ auch ohne Ziffern und @ am Rand. */
const readings = (part: string) => [unleet(part), unleet(part.replace(/^[\d@]+|\d+$/g, ''))];

export function isOffensive(text: string): boolean {
  // ! und | stehen nur zwischen Buchstaben für ein i, sonst sind es Satzzeichen.
  const chunks = fold(text)
    .replace(/(?<=[\p{L}\d@$])[!|](?=[\p{L}\d@$])/gu, 'i')
    .split(/\s+/u)
    .map((chunk) => chunk.split(/[^\p{L}\d@$]+/u).filter((part) => part !== ''));

  for (const parts of chunks) {
    // „a.r.s.c.h“, „arsch-loch“: einzeln und ohne die Trennzeichen.
    const candidates = parts.length > 1 ? [...parts, parts.join('')] : parts;
    if (candidates.some((part) => readings(part).some(hit))) return true;
  }

  const words = chunks.flat().map(unleet);
  if (PHRASE.test(words.join(' '))) return true;

  // „f o t z e“: mindestens drei einzelne Zeichen hintereinander.
  const runs = words
    .map((word) => (word.length === 1 ? word : ' '))
    .join('')
    .split(/ +/);
  return runs.some((run) => run.length >= 3 && (hit(run) || SPACED.test(run)));
}

/** Für die Ausgabe: der ganze Text oder die Maske. */
export const censored = (text: string): string => (isOffensive(text) ? MASKE : text);
