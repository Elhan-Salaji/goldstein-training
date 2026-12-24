import { describe, expect, it } from 'vitest';
import { topmost } from './reveal-order.ts';

const box = (item: string, y: number, width = 300, height = 48) => ({ item, y, width, height });

describe('Erstes fehlerhaftes Feld', () => {
  it('ist das oberste, unabhängig von der Reihenfolge der Anmeldung', () => {
    expect(topmost([box('passwort', 400), box('name', 120), box('email', 260)])).toBe('name');
  });

  it('überspringt Felder verdeckter Ansichten', () => {
    expect(topmost([box('verdeckt', 0, 0, 0), box('sichtbar', 500)])).toBe('sichtbar');
  });

  it('gilt auch oberhalb des sichtbaren Bereichs', () => {
    expect(topmost([box('unten', 90), box('herausgescrollt', -240)])).toBe('herausgescrollt');
  });

  it('gibt ohne Fehler nichts zurück', () => {
    expect(topmost([])).toBeUndefined();
  });
});
