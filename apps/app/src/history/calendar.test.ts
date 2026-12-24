import { describe, expect, it } from 'vitest';
import { dayName, formatMonth, monthGrid, shiftMonth } from './calendar.ts';

describe('Monatskalender', () => {
  it('beginnt am Montag und füllt mit leeren Tagen', () => {
    const grid = monthGrid('2026-12');
    expect(grid).toHaveLength(5);
    expect(grid[0]?.[0]).toBeNull();
    expect(grid[0]?.[1]).toEqual({ day: '2026-12-01', number: 1 });
    expect(grid[4]?.[3]).toEqual({ day: '2026-12-31', number: 31 });
    expect(grid[4]?.[4]).toBeNull();
  });

  it('Februar mit Montag als Erstem hat genau vier Wochen', () => {
    expect(monthGrid('2027-02')).toHaveLength(4);
  });

  it('blättert über den Jahreswechsel', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(formatMonth('2026-12')).toBe('Dezember 2026');
  });
});

describe('dayName', () => {
  it('nennt Datum, Training und heute, damit der Zustand ohne Farbe hörbar ist (N1)', () => {
    expect(dayName('2026-12-12', { trained: true, today: true })).toBe(
      '12. Dezember, trainiert, heute',
    );
    expect(dayName('2026-12-01', { trained: false, today: false })).toBe('1. Dezember');
  });
});
