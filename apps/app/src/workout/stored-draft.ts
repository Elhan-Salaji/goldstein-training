/**
 * Der Entwurf in localStorage (nur Web). Er gehört zu einem Konto, lebt
 * höchstens 7 Tage ab der ersten nicht gespeicherten Änderung und enthält nur,
 * was zum Wiederherstellen nötig ist (keine Werte vom letzten Mal).
 */
import { EXERCISE_TYPES, SET_TYPES } from '@gt/contracts';
import { Platform } from 'react-native';
import { type Draft, newKey } from './draft.ts';

const PREFIX = 'gt.workout-entwurf.';
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** So weit darf ein Zeitstempel vorauseilen, etwa nach einer Zeitkorrektur des Geräts. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;
/** Welches Konto gerade angemeldet ist, für alle Tabs dieses Browsers. */
const ACCOUNT_KEY = 'gt.entwurf-konto';

/** Worauf der Entwurf aufbaut und was zuletzt gesendet wurde (server-state.ts). */
export interface Known {
  base: string | null;
  sent: string | null;
}

interface Entry extends Known {
  savedAt: number;
  draft: Draft;
}

/** null, wenn es keinen Speicher gibt (nativ, gesperrt im Browser). */
function browserStorage() {
  try {
    return Platform.OS === 'web' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

/** Angemeldetes Konto. Ohne Konto wird nichts gelesen und nichts geschrieben. */
let owner: string | null = null;

export const draftOwner = (): string | null => owner;

/** false, wenn in diesem Browser inzwischen ein anderes oder kein Konto angemeldet ist. */
export function ownsDrafts(): boolean {
  const storage = browserStorage();
  return storage === null || storage.getItem(ACCOUNT_KEY) === owner;
}

const keyFor = (id: string): string | null => (owner === null ? null : `${PREFIX}${owner}.${id}`);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === 'string';
const isTextOrNull = (value: unknown) => value === null || isText(value);
const isNumberOrNull = (value: unknown) => value === null || typeof value === 'number';

const isSet = (set: unknown) =>
  isRecord(set) &&
  (SET_TYPES as readonly unknown[]).includes(set['setType']) &&
  typeof set['completed'] === 'boolean' &&
  isRecord(set['values']) &&
  Object.values(set['values']).every(isText);

const isExercise = (exercise: unknown) =>
  isRecord(exercise) &&
  ['exerciseId', 'name', 'notes'].every((key) => isText(exercise[key])) &&
  (EXERCISE_TYPES as readonly unknown[]).includes(exercise['exerciseType']) &&
  isTextOrNull(exercise['thumbnail']) &&
  isNumberOrNull(exercise['supersetGroup']) &&
  isNumberOrNull(exercise['restSeconds']) &&
  Array.isArray(exercise['sets']) &&
  exercise['sets'].every(isSet);

const isEntry = (entry: unknown): entry is Entry => {
  if (!isRecord(entry) || typeof entry['savedAt'] !== 'number') return false;
  if (!isTextOrNull(entry['base']) || !isTextOrNull(entry['sent'])) return false;
  const draft = entry['draft'];
  return (
    isRecord(draft) &&
    ['name', 'notes', 'startedAt'].every((key) => isText(draft[key])) &&
    Array.isArray(draft['exercises']) &&
    draft['exercises'].every(isExercise)
  );
};

/** Liest einen Eintrag. Kaputte und abgelaufene werden dabei gelöscht. */
function entryAt(key: string | null): Entry | null {
  const storage = browserStorage();
  if (storage === null || key === null) return null;
  const text = storage.getItem(key);
  if (text === null) return null;
  try {
    const entry: unknown = JSON.parse(text);
    if (isEntry(entry)) {
      const age = Date.now() - entry.savedAt;
      if (age < MAX_AGE_MS && age > -CLOCK_SKEW_MS) return entry;
    }
  } catch {
    // Kein JSON: wie jeder kaputte Eintrag verwerfen.
  }
  storage.removeItem(key);
  return null;
}

function put(key: string, entry: Entry): void {
  try {
    browserStorage()?.setItem(key, JSON.stringify(entry));
  } catch {
    // Speicher voll oder gesperrt: Der Entwurf lebt dann nur im Arbeitsspeicher.
  }
}

export function readDraft(id: string): Draft | null {
  const entry = entryAt(keyFor(id));
  if (entry === null) return null;
  return {
    ...entry.draft,
    exercises: entry.draft.exercises.map((exercise) => ({
      ...exercise,
      key: newKey(),
      previousSets: [],
      sets: exercise.sets.map((set) => ({ ...set, key: newKey() })),
    })),
  };
}

export const readKnown = (id: string): Known => {
  const entry = entryAt(keyFor(id));
  return { base: entry?.base ?? null, sent: entry?.sent ?? null };
};

export function writeDraft(id: string, draft: Draft, known: Known): void {
  const key = keyFor(id);
  // Ein anderer Tab hat abgemeldet oder das Konto gewechselt: nichts mehr ablegen.
  if (key === null || !ownsDrafts()) return;
  const before = entryAt(key);
  put(key, {
    savedAt: before?.savedAt ?? Date.now(),
    base: known.base ?? before?.base ?? null,
    sent: known.sent ?? before?.sent ?? null,
    draft: {
      name: draft.name,
      notes: draft.notes,
      startedAt: draft.startedAt,
      exercises: draft.exercises.map((exercise) => ({
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        exerciseType: exercise.exerciseType,
        thumbnail: exercise.thumbnail,
        supersetGroup: exercise.supersetGroup,
        restSeconds: exercise.restSeconds,
        notes: exercise.notes,
        sets: exercise.sets.map(({ setType, values, completed }) => ({
          setType,
          values,
          completed,
        })),
      })) as Draft['exercises'],
    },
  });
}

/** Nur Version und letzten Versuch nachtragen, ohne einen Entwurf anzulegen. */
export function writeKnown(id: string, known: Known): void {
  const key = keyFor(id);
  const entry = entryAt(key);
  if (key !== null && entry !== null) put(key, { ...entry, ...known });
}

export function removeDraft(id: string): void {
  const key = keyFor(id);
  if (key !== null) browserStorage()?.removeItem(key);
}

const draftKeys = (): string[] => {
  const storage = browserStorage();
  return storage === null ? [] : Object.keys(storage).filter((key) => key.startsWith(PREFIX));
};

/** Workouts mit Entwurf des angemeldeten Kontos. */
export const draftIds = (): string[] => {
  if (owner === null) return [];
  const mine = `${PREFIX}${owner}.`;
  return draftKeys()
    .filter((key) => key.startsWith(mine))
    .map((key) => key.slice(mine.length));
};

/** Beim App-Start, auch ohne Anmeldung. */
export function dropExpiredDrafts(): void {
  for (const key of draftKeys()) entryAt(key);
}

/** Anmeldung: Entwürfe anderer Konten haben in diesem Browser nichts mehr verloren. */
export function setDraftOwner(userId: string): void {
  owner = userId;
  try {
    browserStorage()?.setItem(ACCOUNT_KEY, userId);
  } catch {
    // Speicher voll oder gesperrt: Dann entsteht auch kein Entwurf.
  }
  for (const key of draftKeys()) {
    if (!key.startsWith(`${PREFIX}${userId}.`)) browserStorage()?.removeItem(key);
  }
  dropExpiredDrafts();
}

export function removeAllDrafts(): void {
  for (const key of draftKeys()) browserStorage()?.removeItem(key);
  browserStorage()?.removeItem(ACCOUNT_KEY);
  owner = null;
}
