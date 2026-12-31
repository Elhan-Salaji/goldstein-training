import type { WorkoutSummary } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { PAGE, workoutsOfMonth } from './month-workouts.ts';

const workout = (startedAt: string) => ({ id: startedAt, startedAt }) as WorkoutSummary;

/** Wie die API: alles vor `before`, neueste zuerst, höchstens eine Seite. */
function server(starts: string[]) {
  const asked: string[] = [];
  const page = (before: string) => {
    asked.push(before);
    return Promise.resolve(
      [...starts]
        .sort()
        .reverse()
        .filter((start) => start < before)
        .slice(0, PAGE)
        .map(workout),
    );
  };
  return { page, asked };
}

const many = (month: string, count: number) =>
  Array.from(
    { length: count },
    (_, index) =>
      `${month}-10T${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00.000Z`,
  );

describe('Workouts eines Monats', () => {
  it('nimmt nur den Monat, nach Berliner Zeit', async () => {
    const { page } = server([
      '2026-10-31T23:30:00.000Z', // in Berlin schon November
      '2026-11-30T23:30:00.000Z', // in Berlin schon Dezember
      '2026-11-15T10:00:00.000Z',
      '2026-10-15T10:00:00.000Z',
    ]);
    const result = await workoutsOfMonth('2026-11', page);
    expect(result.list.map((entry) => entry.startedAt)).toEqual([
      '2026-11-15T10:00:00.000Z',
      '2026-10-31T23:30:00.000Z',
    ]);
    expect(result.none).toBe(false);
  });

  it('liest weitere Seiten, bis der Monat vollständig ist', async () => {
    const { page, asked } = server([...many('2026-11', PAGE + 5), '2026-10-01T10:00:00.000Z']);
    expect((await workoutsOfMonth('2026-11', page)).list).toHaveLength(PAGE + 5);
    expect(asked).toHaveLength(2);
  });

  it('unterscheidet einen leeren Monat von gar keinen Workouts', async () => {
    expect(await workoutsOfMonth('2026-12', server(['2026-10-01T10:00:00.000Z']).page)).toEqual({
      list: [],
      none: false,
    });
    expect(await workoutsOfMonth('2026-12', server([]).page)).toEqual({ list: [], none: true });
  });
});
