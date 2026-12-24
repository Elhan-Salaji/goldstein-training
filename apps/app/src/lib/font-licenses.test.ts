import { describe, expect, it } from 'vitest';
import inter from '../../node_modules/@expo-google-fonts/inter/LICENSE_FONT?raw';
import montserrat from '../../node_modules/@expo-google-fonts/montserrat/LICENSE_FONT?raw';
import { FONT_LICENSES } from './font-licenses.ts';

describe('Schriftlizenzen', () => {
  it('liegen für beide Schriften unverändert mit Copyright-Zeile bei', () => {
    expect(FONT_LICENSES).toEqual([
      { name: 'Montserrat', text: montserrat },
      { name: 'Inter', text: inter },
    ]);
    for (const entry of FONT_LICENSES) {
      expect(entry.text).toMatch(/^Copyright /);
      expect(entry.text).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
  });
});
