import type { OverviewStats } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { formatHours, topMuscles, weekBars, weekDescription } from './overview.ts';

const stats: OverviewStats = {
  range: '1m',
  workouts: 3,
  completedSets: 30,
  volumeKg: 9000,
  durationSeconds: 3 * 3600 + 1800,
  streakWeeks: 2,
  weeks: [
    { weekStart: '2026-11-30', workouts: 2, volumeKg: 6000 },
    { weekStart: '2026-11-16', workouts: 1, volumeKg: 3000 },
  ],
  muscles: [
    { muscleId: 1, name: 'Trizeps', sets: 4.5 },
    { muscleId: 2, name: 'Brust', sets: 9 },
  ],
};

describe('Statistik', () => {
  it('füllt leere Wochen auf', () => {
    const bars = weekBars(stats, new Date('2026-12-04T10:00:00Z'));
    expect(bars.map((bar) => bar.weekStart)).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);
    expect(bars.map((bar) => bar.workouts)).toEqual([0, 0, 1, 0, 2]);
  });

  it('bei „Alle“ ab der ersten Woche', () => {
    expect(weekBars({ ...stats, range: 'all' }, new Date('2026-12-04T10:00:00Z'))).toHaveLength(3);
  });

  it('sortiert Muskeln und schreibt Dauer aus', () => {
    expect(topMuscles(stats).map((muscle) => muscle.name)).toEqual(['Brust', 'Trizeps']);
    expect(formatHours(stats.durationSeconds)).toBe('3 h 30 min');
    expect(formatHours(1500)).toBe('25 min');
  });

  it('nennt für das Diagramm jede Woche mit Wert', () => {
    const description = weekDescription(weekBars(stats, new Date('2026-12-04T10:00:00Z')));
    expect(description).toMatch(/^Workouts pro Woche\. ab /);
    expect(description.match(/: \d+/g)).toEqual([': 0', ': 0', ': 1', ': 0', ': 2']);
  });
});
