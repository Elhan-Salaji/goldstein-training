import { describe, expect, it } from 'vitest';
import { buttonLabel, isRunning, toggle } from '../src/components/carousel-state.ts';

const running = { stopped: false, focused: false, hovered: false };

describe('Karussell', () => {
  it('läuft ohne Pause und bietet Anhalten an', () => {
    expect(isRunning(running)).toBe(true);
    expect(buttonLabel(running)).toBe('Bewegung anhalten');
  });

  it('hält per Schalter an und läuft nach erneutem Klick weiter', () => {
    const stopped = toggle(running);
    expect(isRunning(stopped)).toBe(false);
    expect(buttonLabel(stopped)).toBe('Bewegung fortsetzen');
    expect(isRunning(toggle(stopped))).toBe(true);
  });

  it('steht bei Tastaturfokus, der Schalter setzt trotzdem fort', () => {
    const focused = { ...running, focused: true };
    expect(isRunning(focused)).toBe(false);
    expect(isRunning(toggle(focused))).toBe(true);
  });

  it('steht unter dem Mauszeiger', () => {
    expect(isRunning({ ...running, hovered: true })).toBe(false);
  });
});
