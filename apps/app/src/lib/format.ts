/**
 * Anzeige von Zahlen, Daten und Dauern auf Deutsch. Kalendertage gelten in
 * Europe/Berlin wie in der API, damit „heute“ und die Wochenleiste zur Serie passen.
 */

const TIME_ZONE = 'Europe/Berlin';

const number = (fractionDigits: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: fractionDigits });

/** 82.5 → „82,5“, 7840 → „7.840“. */
export const formatNumber = (value: number, fractionDigits = 1): string =>
  number(fractionDigits).format(value);

/** „1 Übung“, „3 Übungen“. */
export const countLabel = (count: number, one: string, many: string): string =>
  `${formatNumber(count, 0)} ${count === 1 ? one : many}`;

export const formatKg = (value: number): string => `${formatNumber(value)} kg`;

/** Kalendertag (JJJJ-MM-TT) in Berlin. */
export function berlinDay(at: Date): string {
  // en-CA schreibt Daten als JJJJ-MM-TT.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Mittag des Tages, damit Zeitzonen und Sommerzeit beim Rechnen nicht stören. */
const noon = (day: string): Date => new Date(`${day}T12:00:00Z`);

export function addDays(day: string, days: number): string {
  const date = noon(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Montag bis Sonntag der Woche, in der day liegt. */
export function weekOf(day: string): string[] {
  const weekday = (noon(day).getUTCDay() + 6) % 7;
  const monday = addDays(day, -weekday);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export const WEEKDAY_SHORT = ['MO', 'DI', 'MI', 'DO', 'FR', 'SA', 'SO'] as const;

/** „Donnerstag, 3. Dezember“. */
export const formatLongDay = (day: string): string =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(noon(day));

/** „Mo, 30. Nov.“ */
export const formatShortDay = (day: string): string =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(noon(day));

/** „Montag“, für den Rekord-Hinweis. */
export const formatWeekday = (day: string): string =>
  new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'long' }).format(noon(day));

/** Ganze Tage zwischen zwei Kalendertagen. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((noon(to).getTime() - noon(from).getTime()) / 86_400_000);

/** „heute“, „gestern“, „vor 5 Tagen“. */
export function formatDaysAgo(day: string, today: string): string {
  const days = daysBetween(day, today);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${String(days)} Tagen`;
}

/** Minuten zwischen zwei Zeitpunkten, „58 min“. */
export function formatMinutes(startedAt: string, endedAt: string | null): string {
  if (endedAt === null) return '';
  const minutes = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000));
  return `${String(minutes)} min`;
}

/** Stoppuhr „24:18“ oder „1:02:05“. */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return h > 0 ? `${String(h)}:${pad(m)}:${pad(s)}` : `${String(m)}:${pad(s)}`;
}

/** Uhrzeit in Berlin, „7:40“. */
const clockTime = (at: Date): string =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);

/** Für Feed und Kommentare: „heute, 7:40“, „gestern, 18:10“, sonst „Di., 1. Dez.“. */
export function formatWhen(iso: string, now: Date): string {
  const at = new Date(iso);
  const days = daysBetween(berlinDay(at), berlinDay(now));
  if (days <= 0) return `heute, ${clockTime(at)}`;
  if (days === 1) return `gestern, ${clockTime(at)}`;
  return formatShortDay(berlinDay(at));
}
