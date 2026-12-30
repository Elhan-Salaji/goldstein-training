import type { MonthStats } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { formatKg, formatNumber } from '../lib/format.ts';
import { deltaText, isRunningMonth, musclesOfGroup } from './month.ts';
import { formatHours } from './overview.ts';

describe('Monatsüberblick (#144)', () => {
  it('Ohne Vorwert kein Vergleich', () => {
    expect(deltaText(46856, 0, formatKg)).toBeUndefined();
    expect(deltaText(0, 0, formatKg)).toBeUndefined();
  });

  it('Unterschied zum Vormonat mit Vorzeichen, gleich bleibt ohne Zahl', () => {
    const count = (value: number) => formatNumber(value, 0);
    expect(deltaText(12, 10, count)).toBe('+2 zum Vormonat');
    expect(deltaText(8, 10, count)).toBe('−2 zum Vormonat');
    expect(deltaText(10, 10, count)).toBe('wie im Vormonat');
    expect(deltaText(1460, 600, formatKg)).toBe('+860 kg zum Vormonat');
    expect(deltaText(3600, 7200, formatHours)).toBe(`−${formatHours(3600)} zum Vormonat`);
  });

  it('Muskeln einer Gruppe', () => {
    const stats: MonthStats = {
      month: '2026-11',
      totals: { workouts: 1, durationSeconds: 0, volumeKg: 0, completedSets: 3 },
      previous: { workouts: 0, durationSeconds: 0, volumeKg: 0, completedSets: 0 },
      muscleGroups: [],
      muscles: [
        { muscleId: 4, groupId: 1, name: 'Brust', sets: 3 },
        { muscleId: 5, groupId: 4, name: 'Trizeps', sets: 1.5 },
        { muscleId: 3, groupId: 1, name: 'Sägemuskel', sets: 1 },
      ],
    };
    expect(musclesOfGroup(stats, 1).map((muscle) => muscle.name)).toEqual(['Brust', 'Sägemuskel']);
    expect(musclesOfGroup(stats, 7)).toEqual([]);
  });
});

describe('Laufender Monat (#161)', () => {
  it('in Berliner Zeit, auch kurz nach Mitternacht am Monatsersten', () => {
    expect(isRunningMonth('2026-12', new Date('2026-12-05T12:00:00Z'))).toBe(true);
    expect(isRunningMonth('2026-11', new Date('2026-12-05T12:00:00Z'))).toBe(false);
    // 30.11. 23:30 UTC ist in Berlin schon der 1. Dezember.
    expect(isRunningMonth('2026-12', new Date('2026-11-30T23:30:00Z'))).toBe(true);
  });
});
