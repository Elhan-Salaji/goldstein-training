/** Beschriftung der x-Achse, ohne Abhängigkeit von React Native (auch in Tests nutzbar). */

export interface AxisLabel {
  /** Punkt, unter dem die Beschriftung steht. */
  index: number;
  text: string;
  anchor: 'start' | 'middle' | 'end';
}

/** Großzügig geschätzte Breite eines Zeichens bei 11 px und Abstand zweier Beschriftungen. */
const CHAR = 6;
const GAP = 4;

/**
 * Höchstens drei Beschriftungen: erste, mittlere, letzte. Nie zwei gleiche
 * nebeneinander und nie überlappend. Stünde etwas doppelt da, nennen alle den
 * Tag; reicht auch das nicht, fällt eine weg. Die letzte bleibt immer.
 */
export function axisLabels(
  points: readonly { label: string; detail?: string }[],
  plotWidth: number,
): AxisLabel[] {
  const end = points.length - 1;
  if (end < 0) return [];
  if (end === 0) return [{ index: 0, text: points[0]?.label ?? '', anchor: 'middle' }];

  const indexes = [...new Set([0, Math.floor(end / 2), end])];
  const short = indexes.map((index) => points[index]?.label ?? '');
  const repeats = short.some((text, position) => text === short[position - 1]);
  const candidates = indexes.map((index): AxisLabel => {
    const point = points[index];
    return {
      index,
      text: (repeats ? point?.detail : undefined) ?? point?.label ?? '',
      anchor: index === 0 ? 'start' : index === end ? 'end' : 'middle',
    };
  });

  const span = ({ index, text, anchor }: AxisLabel): [number, number] => {
    const width = text.length * CHAR;
    const x = (index / end) * plotWidth;
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
    return [left, left + width];
  };
  const fits = (labels: AxisLabel[]) =>
    labels.every((label, position) => {
      const before = labels[position - 1];
      return (
        before === undefined ||
        (before.text !== label.text && span(label)[0] >= span(before)[1] + GAP)
      );
    });

  // Nach Wichtigkeit: letzte, erste, mittlere.
  const byWeight = [...candidates].sort((a, b) => weight(a) - weight(b));
  return byWeight.reduce<AxisLabel[]>((kept, label) => {
    const next = [...kept, label].sort((a, b) => a.index - b.index);
    return fits(next) ? next : kept;
  }, []);
}

const weight = ({ anchor }: AxisLabel): number => ['end', 'start', 'middle'].indexOf(anchor);
