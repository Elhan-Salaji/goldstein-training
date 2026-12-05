/** Aufbereitung des Monatsüberblicks (#144), ohne React, damit es sich direkt testen lässt. */
import type { MonthStats } from '@gt/contracts';

/** „+2 zum Vormonat“, „−1 h 10 min zum Vormonat“ oder „wie im Vormonat“. */
export function deltaText(
  current: number,
  previous: number,
  format: (value: number) => string,
): string {
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return 'wie im Vormonat';
  return `${diff > 0 ? '+' : '−'}${format(Math.abs(diff))} zum Vormonat`;
}

/** Muskeln einer Gruppe, meiste Sätze zuerst. */
export function musclesOfGroup(stats: MonthStats, groupId: number): MonthStats['muscles'] {
  return stats.muscles.filter((muscle) => muscle.groupId === groupId);
}
