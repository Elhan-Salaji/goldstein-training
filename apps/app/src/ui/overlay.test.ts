import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdFocus, whenFocusFree } from './overlay.ts';

describe('whenFocusFree', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('läuft ohne Überlagerung sofort', () => {
    const run = vi.fn();
    whenFocusFree(run);
    expect(run).toHaveBeenCalledOnce();
  });

  it('wartet, bis alle Überlagerungen abgemeldet sind', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const first = holdFocus();
    const second = holdFocus();
    whenFocusFree(run);
    first();
    first();
    expect(run).not.toHaveBeenCalled();
    second();
    expect(run).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(run).toHaveBeenCalledOnce();
  });

  it('läuft spätestens nach einer Sekunde und lässt sich abbrechen', () => {
    vi.useFakeTimers();
    const release = holdFocus();
    const late = vi.fn();
    const cancelled = vi.fn();
    whenFocusFree(late);
    whenFocusFree(cancelled)();
    vi.advanceTimersByTime(1000);
    expect(late).toHaveBeenCalledOnce();
    expect(cancelled).not.toHaveBeenCalled();
    release();
  });
});
