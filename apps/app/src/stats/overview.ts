/** Aufbereitung von /stats/overview für Balken: Wochen lückenlos, Muskeln sortiert. */
import type { OverviewStats, StatRange } from '@gt/contracts';
import { addDays, berlinDay, formatShortDay, weekOf } from '../lib/format.ts';

export const RANGE_WEEKS: Record<Exclude<StatRange, 'all'>, number> = {
  '1m': 5,
  '3m': 13,
  '1y': 52,
};

export interface WeekBar {
  weekStart: string;
  workouts: number;
  volumeKg: number;
}

/**
 * Die API liefert nur Wochen mit Training. Für die Balken braucht es auch die
 * leeren Wochen, sonst sieht eine Pause nach durchgehendem Training aus.
 */
export function weekBars(stats: OverviewStats, today: Date): WeekBar[] {
  const thisMonday = weekOf(berlinDay(today))[0] ?? berlinDay(today);
  const count =
    stats.range === 'all'
      ? Math.max(
          1,
          ...stats.weeks.map(
            (week) =>
              Math.round((Date.parse(thisMonday) - Date.parse(week.weekStart)) / 604_800_000) + 1,
          ),
        )
      : RANGE_WEEKS[stats.range];
  const byStart = new Map(stats.weeks.map((week) => [week.weekStart, week]));
  return Array.from({ length: Math.min(count, 104) }, (_, index) => {
    const weekStart = addDays(thisMonday, -7 * (count - 1 - index));
    const week = byStart.get(weekStart);
    return { weekStart, workouts: week?.workouts ?? 0, volumeKg: week?.volumeKg ?? 0 };
  });
}

/** Muskeln mit den meisten Sätzen zuerst, höchstens limit. */
export const topMuscles = (stats: OverviewStats, limit = 8): OverviewStats['muscles'] =>
  [...stats.muscles]
    .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name))
    .slice(0, limit);

/** Dauer als „12 h 30 min“. */
export function formatHours(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${String(minutes)} min`;
  return `${String(hours)} h ${String(minutes % 60)} min`;
}

/** Das Balkendiagramm in Worten: jede Woche mit ihrem Wert. */
export const weekDescription = (bars: readonly WeekBar[]): string =>
  `Workouts pro Woche. ${bars
    .map((bar) => `ab ${formatShortDay(bar.weekStart)}: ${String(bar.workouts)}`)
    .join(', ')}`;
