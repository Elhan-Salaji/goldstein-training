/** Monatskalender für den Verlauf: Wochen ab Montag, Tage außerhalb des Monats leer. */
import { addDays, weekOf } from '../lib/format.ts';

export interface CalendarDay {
  day: string;
  /** Tag des Monats, 1 bis 31. */
  number: number;
}

/** month als JJJJ-MM. Jede Woche hat sieben Einträge, null = anderer Monat. */
export function monthGrid(month: string): (CalendarDay | null)[][] {
  const first = `${month}-01`;
  const weeks: (CalendarDay | null)[][] = [];
  let monday = weekOf(first)[0] ?? first;
  while (monday.slice(0, 7) <= month) {
    const week = Array.from({ length: 7 }, (_, index) => {
      const day = addDays(monday, index);
      return day.slice(0, 7) === month ? { day, number: Number(day.slice(8)) } : null;
    });
    if (week.some((entry) => entry !== null)) weeks.push(week);
    monday = addDays(monday, 7);
  }
  return weeks;
}

/** Monat davor oder danach. */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (number - 1) + delta;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const monthName = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** „Dezember 2026“. */
export const formatMonth = (month: string): string =>
  monthName.format(new Date(`${month}-15T12:00:00Z`));

/** Zugänglicher Name eines Kalendertags, z. B. „12. Dezember, trainiert, heute“. */
export function dayName(day: string, state: { trained: boolean; today: boolean }): string {
  const date = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${day}T12:00:00Z`));
  return [date, state.trained ? 'trainiert' : '', state.today ? 'heute' : '']
    .filter((part) => part !== '')
    .join(', ');
}
