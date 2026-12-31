import { describe, expect, it } from 'vitest';
import { ApiError } from '../lib/errors.ts';
import type { Draft } from './draft.ts';
import { rejectedValue } from './rejected-value.ts';

const draft = { exercises: [{ name: 'Rudern' }, { name: 'Bankdrücken' }] } as unknown as Draft;
const rejected = (field: string) =>
  new ApiError(400, 'Ungültige Eingabe', [{ field, message: 'Erlaubt sind 0 bis 1000.' }]);

describe('Abgelehnter Wert', () => {
  it('nennt Übung, Satz und Feld', () => {
    expect(rejectedValue(draft, rejected('exercises.1.sets.1.metrics.weight_kg'))).toBe(
      'Bankdrücken, Satz 2, Gewicht: Erlaubt sind 0 bis 1000.',
    );
  });

  it('bleibt bei der Meldung der API, wenn der Pfad nichts hergibt', () => {
    expect(rejectedValue(draft, rejected('startedAt'))).toBe('Erlaubt sind 0 bis 1000.');
    expect(rejectedValue(draft, rejected('exercises.7.sets.0.metrics.reps'))).toBe(
      'Erlaubt sind 0 bis 1000.',
    );
    expect(rejectedValue(null, new ApiError(400, 'Ungültige Eingabe'))).toBe('Ungültige Eingabe');
  });
});
