/**
 * Übersetzt Daten aus der wger-API (https://wger.de/api/v2/) in unser Modell.
 * Reine Funktionen ohne Netz und Datenbank, damit sie testbar sind.
 *
 * Lizenz: wger-Daten stehen unter CC-BY-SA, pro Übung und pro Übersetzung
 * mit eigenem Autor. Beides wird gespeichert und in der App angezeigt.
 */
import type { EXERCISE_TYPES } from '../db/schema/uebungen.ts';

export const LANGUAGE = { de: 1, en: 2 } as const;

/** Deutsche Namen für die Stammdaten von wger (IDs von wger). */
export const CATEGORIES: Record<number, { key: string; nameDe: string }> = {
  8: { key: 'arms', nameDe: 'Arme' },
  9: { key: 'legs', nameDe: 'Beine' },
  10: { key: 'abs', nameDe: 'Bauch' },
  11: { key: 'chest', nameDe: 'Brust' },
  12: { key: 'back', nameDe: 'Rücken' },
  13: { key: 'shoulders', nameDe: 'Schultern' },
  14: { key: 'calves', nameDe: 'Waden' },
  15: { key: 'cardio', nameDe: 'Cardio' },
};

export const EQUIPMENT: Record<number, { key: string; nameDe: string }> = {
  1: { key: 'barbell', nameDe: 'Langhantel' },
  2: { key: 'sz_bar', nameDe: 'SZ-Stange' },
  3: { key: 'dumbbell', nameDe: 'Kurzhantel' },
  4: { key: 'gym_mat', nameDe: 'Matte' },
  5: { key: 'swiss_ball', nameDe: 'Gymnastikball' },
  6: { key: 'pull_up_bar', nameDe: 'Klimmzugstange' },
  7: { key: 'bodyweight', nameDe: 'Ohne Gerät' },
  8: { key: 'bench', nameDe: 'Flachbank' },
  9: { key: 'incline_bench', nameDe: 'Schrägbank' },
  10: { key: 'kettlebell', nameDe: 'Kettlebell' },
  11: { key: 'resistance_band', nameDe: 'Widerstandsband' },
  12: { key: 'cable_machine', nameDe: 'Kabelzug' },
};

/**
 * Muskeln aus wger mit deutschem Namen und Gruppe. Die IDs der Gruppen stehen in
 * Migration 0034: 1 Brust, 2 Rücken, 3 Schultern, 4 Arme, 5 Bauch, 6 Beine, 7 Gesäß.
 */
export const MUSCLES: Record<number, { key: string; nameDe: string; groupId: number }> = {
  1: { key: 'biceps', nameDe: 'Bizeps', groupId: 4 },
  2: { key: 'front_delts', nameDe: 'Vordere Schulter', groupId: 3 },
  3: { key: 'serratus', nameDe: 'Sägemuskel', groupId: 1 },
  4: { key: 'chest', nameDe: 'Brust', groupId: 1 },
  5: { key: 'triceps', nameDe: 'Trizeps', groupId: 4 },
  6: { key: 'abs', nameDe: 'Gerader Bauchmuskel', groupId: 5 },
  7: { key: 'calves', nameDe: 'Waden', groupId: 6 },
  8: { key: 'glutes', nameDe: 'Gesäß', groupId: 7 },
  9: { key: 'traps', nameDe: 'Trapezmuskel', groupId: 2 },
  10: { key: 'quads', nameDe: 'Oberschenkel vorne', groupId: 6 },
  11: { key: 'hamstrings', nameDe: 'Oberschenkel hinten', groupId: 6 },
  12: { key: 'lats', nameDe: 'Breiter Rückenmuskel', groupId: 2 },
  13: { key: 'brachialis', nameDe: 'Oberarmmuskel', groupId: 4 },
  14: { key: 'obliques', nameDe: 'Schräge Bauchmuskeln', groupId: 5 },
  15: { key: 'soleus', nameDe: 'Schollenmuskel', groupId: 6 },
};

export interface WgerLicense {
  id: number;
  short_name: string;
  url: string;
}

export interface WgerTranslation {
  language: number;
  name: string;
  description: string;
  license: number;
  license_author: string | null;
}

export interface WgerExercise {
  uuid: string;
  category: { id: number };
  equipment: { id: number }[];
  muscles: { id: number }[];
  muscles_secondary: { id: number }[];
  license: { short_name: string; url: string };
  license_author: string | null;
  translations: WgerTranslation[];
}

export interface ImportedExercise {
  sourceRef: string;
  license: string;
  licenseAuthor: string;
  licenseUrl: string;
  exerciseType: (typeof EXERCISE_TYPES)[number];
  categoryId: number;
  equipmentIds: number[];
  muscles: { muscleId: number; role: 'primary' | 'secondary' }[];
  translations: {
    locale: 'de' | 'en';
    name: string;
    instructions: string;
    license: string;
    licenseAuthor: string;
  }[];
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
};

// Tags, nach denen ein Zeilenumbruch folgt.
const BLOCK_TAGS = new Set(['p', '/p', 'br', 'br/', 'li', '/li', '/ul', '/ol', 'div', '/div']);

/**
 * Macht aus der HTML-Beschreibung von wger einfachen Text. Läuft Zeichen für
 * Zeichen, statt Tags per Regex zu ersetzen. Das Ergebnis wird später nur als
 * Text angezeigt, nie als HTML.
 */
export function htmlToText(html: string): string {
  let text = '';
  let tag = '';
  let inTag = false;
  for (const char of html) {
    if (inTag) {
      if (char === '>') {
        inTag = false;
        const name = (tag.trim().split(/\s/)[0] ?? '').toLowerCase();
        if (name === 'li') text += '\n• ';
        else if (BLOCK_TAGS.has(name)) text += '\n';
        tag = '';
      } else {
        tag += char;
      }
    } else if (char === '<') {
      inTag = true;
    } else {
      text += char;
    }
  }
  const decoded = text.replace(/&(#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#')) return String.fromCodePoint(Number(code.slice(1)));
    return ENTITIES[code] ?? entity;
  });
  return decoded
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n')
    .trim();
}

/** Übungstyp aus Kategorie und Geräten. Admins können ihn später ändern. */
export function guessExerciseType(exercise: WgerExercise): ImportedExercise['exerciseType'] {
  if (exercise.category.id === 15) return 'distance_duration';
  // Viele Geräteübungen haben in wger kein Gerät eingetragen. Körpergewicht nur,
  // wenn wger es ausdrücklich sagt (ohne Gerät, höchstens Matte).
  const equipment = exercise.equipment.map((item) => item.id);
  if (equipment.includes(7) && equipment.every((id) => id === 7 || id === 4)) {
    return 'bodyweight_reps';
  }
  return 'weight_reps';
}

const author = (value: string | null | undefined): string =>
  value !== null && value !== undefined && value.trim() !== '' ? value.trim() : 'wger.de';

/**
 * Übersetzt eine Übung. Ohne deutschen oder englischen Namen gibt es nichts
 * zu importieren (null).
 */
export function transformExercise(
  exercise: WgerExercise,
  licenses: Map<number, WgerLicense>,
): ImportedExercise | null {
  const translations: ImportedExercise['translations'] = [];
  for (const [locale, language] of Object.entries(LANGUAGE) as ['de' | 'en', number][]) {
    const translation = exercise.translations.find((item) => item.language === language);
    if (translation === undefined || translation.name.trim() === '') continue;
    translations.push({
      locale,
      name: translation.name.trim(),
      instructions: htmlToText(translation.description),
      license: licenses.get(translation.license)?.short_name ?? exercise.license.short_name,
      licenseAuthor: author(translation.license_author),
    });
  }
  if (translations.length === 0 || CATEGORIES[exercise.category.id] === undefined) return null;

  const primary = exercise.muscles.map((item) => item.id).filter((id) => id in MUSCLES);
  const secondary = exercise.muscles_secondary
    .map((item) => item.id)
    .filter((id) => id in MUSCLES && !primary.includes(id));

  return {
    sourceRef: exercise.uuid,
    license: exercise.license.short_name.trim(),
    licenseAuthor: author(exercise.license_author),
    licenseUrl: exercise.license.url,
    exerciseType: guessExerciseType(exercise),
    categoryId: exercise.category.id,
    equipmentIds: [...new Set(exercise.equipment.map((item) => item.id))].filter(
      (id) => id in EQUIPMENT,
    ),
    muscles: [
      ...primary.map((muscleId) => ({ muscleId, role: 'primary' as const })),
      ...secondary.map((muscleId) => ({ muscleId, role: 'secondary' as const })),
    ],
    translations,
  };
}
