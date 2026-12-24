import type { TypeMetric, WorkoutDetail } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { color } from '../ui/theme.ts';
import { shareCardSvg, shareData } from './card.ts';
import { withFontFaces } from './card-fonts.ts';

const kg: TypeMetric = {
  key: 'weight_kg',
  required: true,
  valueType: 'decimal',
  unitDimension: 'mass',
  min: 0,
  max: 1000,
};
const reps: TypeMetric = {
  key: 'reps',
  required: true,
  valueType: 'integer',
  unitDimension: 'count',
  min: 0,
  max: 1000,
};
const byType = { weight_reps: [kg, reps] };

const exercise = (
  id: string,
  name: string,
  weights: number[],
): WorkoutDetail['exercises'][number] => ({
  id,
  exerciseId: id,
  name,
  exerciseType: 'weight_reps',
  thumbnail: null,
  supersetGroup: null,
  restSeconds: null,
  notes: 'Schulter zwickt',
  previousSets: [],
  sets: weights.map((weight, index) => ({
    id: `${id}${String(index)}`,
    setType: index === 0 ? 'warmup' : 'normal',
    metrics: { weight_kg: weight, reps: 5 },
    completed: true,
  })),
});

const workout: WorkoutDetail = {
  id: 'w',
  name: 'Push <Tag> & "Brust"',
  notes: 'Knie tut weh',
  routineId: null,
  startedAt: '2026-12-04T08:00:00Z',
  endedAt: '2026-12-04T09:02:00Z',
  exercises: [
    exercise('a', 'Bankdrücken LH', [40, 80, 82.5]),
    ...Array.from({ length: 7 }, (_, index) =>
      exercise(`x${String(index)}`, `Übung ${String(index)}`, [10, 20]),
    ),
  ],
  records: [
    { exerciseId: 'a', type: 'heaviest_weight', value: 82.5, setId: 'a2' },
    { exerciseId: 'a', type: 'best_workout_volume', value: 812.5, setId: null },
  ],
};

describe('Teilbares Bild', () => {
  const data = shareData(workout, byType);

  it('fasst das Workout ohne Aufwärmsätze zusammen', () => {
    expect(data.stats).toEqual([
      { label: 'Dauer', value: '62 min' },
      { label: 'Volumen', value: '1.512,5 kg' },
      { label: 'Sätze', value: '9' },
      { label: 'Rekorde', value: '2' },
    ]);
    expect(data.records).toEqual(['Bankdrücken LH: Gewicht 82,5 kg']);
    expect(data.exercises[0]).toEqual({
      name: 'Bankdrücken LH',
      detail: '2 Sätze · bester 82,5 × 5',
    });
    expect(data.exercises).toHaveLength(6);
    expect(data.moreExercises).toBe(2);
  });

  it('enthält keine Notizen und maskiert Sonderzeichen', () => {
    const svg = shareCardSvg(data);
    expect(svg).not.toContain('weh');
    expect(svg).not.toContain('zwickt');
    expect(svg).toContain('PUSH &lt;TAG&gt; &amp; &quot;BRUST&quot;');
    expect(svg).not.toContain('<Tag>');
    expect(
      svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"'),
    ).toBe(true);
  });

  it('setzt lange Namen kleiner und kürzt sie', () => {
    const svg = shareCardSvg({ ...data, name: 'Oberkörper Push mit langem Namen' });
    expect(svg).toContain('font-size="52"');
    expect(svg).toContain('OBERKÖRPER PUSH MIT L…');
  });

  it('nimmt Grund und Schriften aus dem Thema', () => {
    const svg = shareCardSvg(data);
    expect(svg).toContain(`fill="${color.background}"`);
    for (const family of [
      'Montserrat_600SemiBold',
      'Montserrat_700Bold',
      'Inter_400Regular',
      'Inter_600SemiBold',
    ]) {
      expect(svg).toContain(`font-family="${family}`);
    }
    expect(svg).not.toContain('Open Sans');
    expect(svg).not.toContain('font-weight');
  });
});

describe('Schriften im Bild', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>A</text></svg>';

  it('bettet die Schnitte als Daten ein', () => {
    const out = withFontFaces(svg, [
      { family: 'Inter_400Regular', data: 'data:font/ttf;base64,AA' },
    ]);
    expect(out).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@font-face{font-family:Inter_400Regular;src:url(data:font/ttf;base64,AA)}</style><text>',
    );
  });

  it('lässt das Bild ohne Schriften unverändert', () => {
    expect(withFontFaces(svg, [])).toBe(svg);
  });
});
