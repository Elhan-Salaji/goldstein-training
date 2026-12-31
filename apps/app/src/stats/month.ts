/** Aufbereitung des Monatsüberblicks (#144), ohne React, damit es sich direkt testen lässt. */
import type { MonthStats } from '@gt/contracts';
import { berlinDay } from '../lib/format.ts';

/**
 * „+2 zum Vormonat“, „−1 h 10 min zum Vormonat“ oder „wie im Vormonat“.
 * Ohne Vorwert gibt es nichts zu vergleichen.
 */
export function deltaText(
  current: number,
  previous: number,
  format: (value: number) => string,
): string | undefined {
  if (previous === 0) return undefined;
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return 'wie im Vormonat';
  return `${diff > 0 ? '+' : '−'}${format(Math.abs(diff))} zum Vormonat`;
}

/** Läuft der Monat noch (Berliner Zeit)? Dann zählt der Vergleich bis jetzt gegen den ganzen Vormonat (#161). */
export function isRunningMonth(month: string, now: Date): boolean {
  return berlinDay(now).slice(0, 7) === month;
}

/** Muskeln einer Gruppe, meiste Sätze zuerst. */
export function musclesOfGroup(stats: MonthStats, groupId: number): MonthStats['muscles'] {
  return stats.muscles.filter((muscle) => muscle.groupId === groupId);
}
