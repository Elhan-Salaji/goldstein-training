import { describe, expect, it } from 'vitest';
import { chartMetric, chartPoints } from '../exercises/progress.ts';
import { axisLabels } from './axis-labels.ts';

/** Nutzbare Breite bei 320 px Bildschirm. */
const NARROW = 210;

const metric = chartMetric('weight_reps');

function axis(dates: string[], width = NARROW): string[] {
  if (metric === null) throw new Error('Kennzahl fehlt');
  const series = dates.map((date) => ({
    workoutId: 'w',
    date,
    heaviestWeightKg: 60,
    bestE1rmKg: 90,
    maxReps: 8,
    volumeKg: 500,
  }));
  return axisLabels(chartPoints(series, metric, false), width).map((label) => label.text);
}

/** `count` Werte, gleichmäßig über `days` Tage ab dem Start. */
const spread = (start: string, days: number, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const offset = Math.round((index * days) / Math.max(1, count - 1));
    return new Date(Date.parse(`${start}T12:00:00Z`) + offset * 86_400_000)
      .toISOString()
      .slice(0, 10);
  });

describe('Achse des Diagramms', () => {
  it('ohne Werte nichts, ein Wert steht mittig', () => {
    expect(axisLabels([], NARROW)).toEqual([]);
    expect(axisLabels([{ label: 'Dez' }], NARROW)).toEqual([
      { index: 0, text: 'Dez', anchor: 'middle' },
    ]);
  });

  it('2, 3, 8 und 40 Werte', () => {
    expect(axis(['2026-10-01', '2026-12-30'])).toEqual(['Okt', 'Dez']);
    expect(axis(['2026-10-01', '2026-11-15', '2026-12-30'])).toEqual(['Okt', 'Nov', 'Dez']);
    expect(axis(spread('2026-05-01', 210, 8))).toEqual(['Mai', 'Jul', 'Nov']);
    expect(axis(spread('2026-10-01', 90, 40))).toHaveLength(3);
  });

  it('63 Tage: statt „Okt Okt Dez“ die Tage', () => {
    expect(axis(['2026-10-01', '2026-10-20', '2026-12-03'])).toEqual([
      '1. Okt.',
      '20. Okt.',
      '3. Dez.',
    ]);
  });

  it('gehäufte Werte: statt „Okt Dez Dez“ die Tage', () => {
    expect(axis(['2026-10-03', '2026-12-01', '2026-12-28'])).toEqual([
      '3. Okt.',
      '1. Dez.',
      '28. Dez.',
    ]);
  });

  it('gleiche Tage stehen nie nebeneinander', () => {
    expect(axis(['2026-12-12', '2026-12-12'])).toEqual(['12. Dez.']);
    expect(axis(['2026-10-03', '2026-12-28', '2026-12-28'])).toEqual(['3. Okt.', '28. Dez.']);
    expect(axis(Array.from({ length: 40 }, () => '2026-12-12'))).toEqual(['12. Dez.']);
  });

  it('Monats- und Jahreswechsel', () => {
    expect(axis(['2026-11-30', '2026-12-01'])).toEqual(['30. Nov.', '1. Dez.']);
    expect(axis(['2026-12-31', '2027-01-01'])).toEqual(['31. Dez.', '1. Jan.']);
    // Ein Jahr Abstand: gleicher Monat, gleicher Tag, also nur der neuere Wert.
    expect(axis(['2025-12-12', '2026-12-12'])).toEqual(['12. Dez.']);
    expect(axis(['2025-12-03', '2026-12-12'])).toEqual(['3. Dez.', '12. Dez.']);
  });

  it('nie überlappend und nie doppelt, für jede Anzahl bei 320 px', () => {
    for (const days of [0, 1, 20, 62, 63, 120, 365, 730]) {
      for (let count = 1; count <= 40; count += 1) {
        const texts = axis(spread('2026-03-28', days, count));
        expect(texts.length).toBeGreaterThan(0);
        texts.forEach((text, position) => {
          expect(text).not.toBe(texts[position - 1]);
        });
      }
    }
  });
});
