/** Die abgeschlossenen Workouts eines Monats, aus den seitenweisen Antworten von GET /workouts. */
import type { WorkoutSummary } from '@gt/contracts';
import { berlinDay } from '../lib/format.ts';
import { shiftMonth } from './calendar.ts';

export const PAGE = 50;

export interface MonthWorkouts {
  list: WorkoutSummary[];
  /** Weder in diesem Monat noch davor gibt es eines. */
  none: boolean;
}

export const monthOf = (workout: WorkoutSummary) =>
  berlinDay(new Date(workout.startedAt)).slice(0, 7);

/** `page` liefert Workouts, die vor `before` begonnen haben, neueste zuerst. */
export async function workoutsOfMonth(
  month: string,
  page: (before: string) => Promise<WorkoutSummary[]>,
): Promise<MonthWorkouts> {
  // Ein Tag Luft: Der Monat endet in Berlin, nicht in UTC.
  let before = `${shiftMonth(month, 1)}-02T00:00:00.000Z`;
  const list: WorkoutSummary[] = [];
  let found = 0;
  for (;;) {
    const entries = await page(before);
    found += entries.length;
    list.push(...entries.filter((workout) => monthOf(workout) === month));
    const last = entries.at(-1);
    if (last === undefined || entries.length < PAGE || monthOf(last) < month) break;
    before = last.startedAt;
  }
  return { list, none: found === 0 };
}
