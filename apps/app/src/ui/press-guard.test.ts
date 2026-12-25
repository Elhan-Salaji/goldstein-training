import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ignoreKeyRepeat, noteConfirm, PRESS_DELAY_MS, pressAllowed } from './press-guard.ts';

describe('Schutz vor Mehrfachklicks', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('nimmt erst nach der Wartezeit seit dem Erscheinen an', () => {
    const shownAt = Date.now();
    vi.advanceTimersByTime(PRESS_DELAY_MS - 1);
    expect(pressAllowed(shownAt)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(pressAllowed(shownAt)).toBe(true);
  });

  it('wartet nach einer Bestätigung auch für nachrückende Aktionen', () => {
    noteConfirm();
    vi.advanceTimersByTime(PRESS_DELAY_MS - 1);
    expect(pressAllowed()).toBe(false);
    vi.advanceTimersByTime(1);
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
