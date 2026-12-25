import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ignoreKeyRepeat, noteConfirm, PRESS_DELAY_MS, pressAllowed } from './press-guard.ts';

describe('Schutz vor Mehrfachklicks', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Ruhe nach dem vorigen Test.
    vi.advanceTimersByTime(PRESS_DELAY_MS);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('nimmt erst nach der Wartezeit seit dem Erscheinen an', () => {
    const shownAt = Date.now();
    vi.advanceTimersByTime(PRESS_DELAY_MS);
    expect(pressAllowed(shownAt)).toBe(true);
  });

  it('ein abgewiesener Druck startet die Wartezeit neu', () => {
    const shownAt = Date.now();
    for (let press = 0; press < 5; press += 1) {
      vi.advanceTimersByTime(PRESS_DELAY_MS - 50);
      expect(pressAllowed(shownAt)).toBe(false);
    }
    vi.advanceTimersByTime(PRESS_DELAY_MS);
    expect(pressAllowed(shownAt)).toBe(true);
  });

  it('ein früher Druck, dann einer nach Ruhe zählt', () => {
    const shownAt = Date.now();
    vi.advanceTimersByTime(200);
    expect(pressAllowed(shownAt)).toBe(false);
    vi.advanceTimersByTime(550);
    expect(pressAllowed(shownAt)).toBe(true);
  });

  it('wartet nach einer Bestätigung auch für nachrückende Aktionen', () => {
    noteConfirm();
    vi.advanceTimersByTime(PRESS_DELAY_MS - 1);
    expect(pressAllowed()).toBe(false);
    vi.advanceTimersByTime(PRESS_DELAY_MS);
    expect(pressAllowed()).toBe(true);
  });

  it('schluckt nur die Wiederholung von Enter und Leertaste', () => {
    const preventDefault = vi.fn();
    ignoreKeyRepeat({ key: 'Enter', repeat: false, preventDefault });
    ignoreKeyRepeat({ key: 'Tab', repeat: true, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    ignoreKeyRepeat({ key: 'Enter', repeat: true, preventDefault });
    ignoreKeyRepeat({ key: ' ', repeat: true, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });
});
