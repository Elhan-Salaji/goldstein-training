import { describe, expect, it } from 'vitest';
import {
  addDays,
  berlinDay,
  countLabel,
  daysBetween,
  formatClock,
  formatDaysAgo,
  formatKg,
  formatLongDay,
  formatMinutes,
  formatNumber,
  formatShortDay,
  weekOf,
} from './format.ts';

describe('Zahlen', () => {
  it('deutsch mit Komma und Tausenderpunkt', () => {
    expect(formatNumber(82.5)).toBe('82,5');
    expect(formatNumber(7840)).toBe('7.840');
    expect(formatKg(96)).toBe('96 kg');
    expect(countLabel(1, 'Übung', 'Übungen')).toBe('1 Übung');
    expect(countLabel(3, 'Übung', 'Übungen')).toBe('3 Übungen');
  });
});

describe('Tage', () => {
  it('Kalendertag in Berlin, auch kurz vor Mitternacht UTC', () => {
    expect(berlinDay(new Date('2026-12-03T23:30:00Z'))).toBe('2026-12-04');
    expect(berlinDay(new Date('2026-07-01T21:59:00Z'))).toBe('2026-07-01');
  });

  it('Woche beginnt am Montag', () => {
    const week = weekOf('2026-12-03');
    expect(week[0]).toBe('2026-11-30');
    expect(week[6]).toBe('2026-12-06');
    expect(weekOf('2026-12-06')[0]).toBe('2026-11-30');
  });

  it('rechnet über Monats- und Zeitumstellung', () => {
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(daysBetween('2026-11-28', '2026-12-03')).toBe(5);
  });

  it('beschreibt Abstände', () => {
    expect(formatDaysAgo('2026-12-03', '2026-12-03')).toBe('heute');
    expect(formatDaysAgo('2026-12-02', '2026-12-03')).toBe('gestern');
    expect(formatDaysAgo('2026-11-28', '2026-12-03')).toBe('vor 5 Tagen');
  });

  it('schreibt Daten aus', () => {
    expect(formatLongDay('2026-12-03')).toBe('Donnerstag, 3. Dezember');
    expect(formatShortDay('2026-11-30')).toBe('Mo., 30. Nov.');
  });
});

describe('Dauer', () => {
  it('Minuten und Stoppuhr', () => {
    expect(formatMinutes('2026-12-03T10:00:00Z', '2026-12-03T10:58:20Z')).toBe('58 min');
    expect(formatMinutes('2026-12-03T10:00:00Z', null)).toBe('');
    expect(formatClock(1458)).toBe('24:18');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(-3)).toBe('0:00');
  });
});
