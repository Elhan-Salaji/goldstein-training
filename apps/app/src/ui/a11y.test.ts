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

  it('schweigt im Web (dort role="alert") und ohne Text', () => {
    const said = spy();
    announce('Fehler', 'web');
    announce('', 'ios');
    announce(undefined, 'ios');
    expect(said).not.toHaveBeenCalled();
  });
});
