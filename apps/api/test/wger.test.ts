import { describe, expect, it } from 'vitest';
import { guessExerciseType, htmlToText, transformExercise } from '../src/wger/transform.ts';
import { bankdruecken, licenses } from './fixtures/wger.ts';

describe('wger: HTML zu Text', () => {
  it('entfernt Tags und macht Listen lesbar', () => {
    expect(htmlToText('<p>Lege dich hin.</p><ul><li>Eins</li><li>Zwei</li></ul>')).toBe(
      'Lege dich hin.\n• Eins\n• Zwei',
    );
  });

  it('übersetzt Entities und lässt keinen Code übrig', () => {
    const text = htmlToText('<p>Fü&szlig;e &amp; Knie &#8211; ok</p><script>alert(1)</script>');
    expect(text).toBe('Füße & Knie – ok\nalert(1)');
    expect(text).not.toContain('<');
  });

  it('kommt mit leerem Text zurecht', () => {
    expect(htmlToText('')).toBe('');
  });
});

describe('wger: Übungstyp', () => {
  it('Cardio misst Strecke und Zeit', () => {
    expect(guessExerciseType({ ...bankdruecken, category: { id: 15 } })).toBe('distance_duration');
  });

  it('Körpergewicht nur, wenn wger es ausdrücklich angibt', () => {
    expect(guessExerciseType({ ...bankdruecken, equipment: [{ id: 7 }] })).toBe('bodyweight_reps');
    expect(guessExerciseType({ ...bankdruecken, equipment: [{ id: 7 }, { id: 4 }] })).toBe(
      'bodyweight_reps',
    );
    expect(guessExerciseType({ ...bankdruecken, equipment: [] })).toBe('weight_reps');
    expect(guessExerciseType(bankdruecken)).toBe('weight_reps');
  });
});

describe('wger: Übung übernehmen', () => {
  it('übernimmt Deutsch und Englisch mit Lizenz und Autor pro Übersetzung', () => {
    const result = transformExercise(bankdruecken, licenses);
    expect(result).toMatchObject({
      sourceRef: bankdruecken.uuid,
      license: 'CC-BY-SA 3',
      licenseAuthor: 'sistab2',
      categoryId: 11,
      equipmentIds: [1, 8],
    });
    expect(result?.translations).toEqual([
      {
        locale: 'de',
        name: 'Bankdrücken LH',
        instructions: 'Lege dich auf die Bank.\n• Stange greifen\n• Drücken',
        license: 'CC-BY-SA 4',
        licenseAuthor: 'wger.de',
      },
      {
        locale: 'en',
        name: 'Bench Press',
        instructions: 'Lie down.',
        license: 'CC-BY-SA 3',
        licenseAuthor: 'x',
      },
    ]);
  });

  it('nimmt Muskeln nur einmal und nur bekannte', () => {
    expect(transformExercise(bankdruecken, licenses)?.muscles).toEqual([
      { muscleId: 4, role: 'primary' },
      { muscleId: 5, role: 'secondary' },
    ]);
  });

  it('überspringt Übungen ohne deutschen oder englischen Namen', () => {
    const nurSpanisch = {
      ...bankdruecken,
      translations: bankdruecken.translations.filter((t) => t.language === 4),
    };
    expect(transformExercise(nurSpanisch, licenses)).toBeNull();
  });
});
