import { describe, expect, it } from 'vitest';
import { UNREACHABLE } from '../lib/errors.ts';
import { formatValue, parseDecimal, isValueProblem, valueProblem } from './format.ts';

describe('Körpermaße eingeben', () => {
  it('Komma und Punkt als Dezimaltrenner', () => {
    expect(parseDecimal('80,5')).toBe(80.5);
    expect(parseDecimal(' 80.25 ')).toBe(80.25);
    expect(parseDecimal('80')).toBe(80);
    expect(parseDecimal('80,555')).toBeNull();
    expect(parseDecimal('-5')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });

  it('Grenzen je Messgröße', () => {
    expect(valueProblem('body_weight_kg', '80,5')).toBeNull();
    expect(valueProblem('body_weight_kg', '8')).toMatch(/zwischen 20 und 400/);
    expect(valueProblem('body_fat_pct', '95')).toMatch(/zwischen 2 und 70/);
    expect(valueProblem('waist_cm', '')).toMatch(/Zahl/);
  });

  it('Anzeige mit Komma', () => {
    expect(formatValue(80.5)).toBe('80,5');
  });
});

describe('Meldung am Feld', () => {
  it('erkennt die Prüfmeldungen, aber keine anderen Fehler', () => {
    expect(isValueProblem(valueProblem('body_weight_kg', 'abc') ?? '')).toBe(true);
    expect(isValueProblem(valueProblem('body_weight_kg', '9999') ?? '')).toBe(true);
    expect(isValueProblem(UNREACHABLE)).toBe(false);
  });
});
