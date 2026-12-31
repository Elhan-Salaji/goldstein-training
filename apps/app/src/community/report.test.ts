import { describe, expect, it } from 'vitest';
import { detailsLabel, receiptText } from './report.ts';

describe('Melden', () => {
  it('fragt bei rechtswidrigen Inhalten, was daran rechtswidrig ist', () => {
    expect(detailsLabel('Rechtswidriger Inhalt')).toBe('Was ist daran rechtswidrig? (freiwillig)');
    expect(detailsLabel('Beleidigend')).toBe('Begründung (freiwillig)');
  });

  it('nennt den Eingang mit Datum und Uhrzeit in deutscher Zeit', () => {
    expect(receiptText('2026-12-31T23:05:00.000Z')).toBe(
      'Meldung eingegangen am 1. Januar 2027 um 00:05 Uhr. Das Ergebnis bekommst du per E-Mail.',
    );
  });
});
