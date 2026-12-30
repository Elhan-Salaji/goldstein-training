import { AccessibilityInfo } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { announce } from './a11y.ts';

describe('announce', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const spy = () => {
    const info = AccessibilityInfo as unknown as { announceForAccessibility: (t: string) => void };
    return vi.spyOn(info, 'announceForAccessibility').mockImplementation(() => undefined);
  };

  it('sagt unter iOS und Android an', () => {
    const said = spy();
    announce('Bitte Wdh eintragen.', 'ios');
    announce('Gespeichert.', 'android');
    expect(said.mock.calls).toEqual([['Bitte Wdh eintragen.'], ['Gespeichert.']]);
  });

  it('schreibt im Web in eine Live-Region, auch denselben Text noch einmal', () => {
    vi.useFakeTimers();
    const said = spy();
    const node = { textContent: '', setAttribute: vi.fn(), style: { cssText: '' } };
    vi.stubGlobal('document', {
      createElement: () => node,
      body: { appendChild: vi.fn(), contains: () => true },
    });
    announce('Satz entfernt.', 'web');
    vi.advanceTimersByTime(100);
    expect(node.textContent).toBe('Satz entfernt.');
    announce('Satz entfernt.', 'web');
    expect(node.textContent).toBe('');
    vi.advanceTimersByTime(100);
    expect(node.textContent).toBe('Satz entfernt.');
    expect(node.setAttribute).toHaveBeenCalledWith('aria-live', 'polite');
    expect(said).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('schweigt ohne Text', () => {
    const said = spy();
    announce('', 'ios');
    announce(undefined, 'ios');
    expect(said).not.toHaveBeenCalled();
  });
});
