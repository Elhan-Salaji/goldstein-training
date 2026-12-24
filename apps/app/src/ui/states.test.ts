import { describe, expect, it } from 'vitest';
import { buttonLook, fieldLook } from './states.ts';
import { color } from './theme.ts';

describe('buttonLook', () => {
  it('füllt den Primärbutton je Zustand mit einem eigenen Gold', () => {
    expect(buttonLook('primary', { pressed: false }).background).toBe(color.accent);
    expect(buttonLook('primary', { pressed: false, hovered: true }).background).toBe(
      color.accentHover,
    );
    expect(buttonLook('primary', { pressed: true }).background).toBe(color.accentPressed);
  });

  it('nimmt deaktivierten Buttons das Gold und den bedienbaren Rahmen', () => {
    expect(buttonLook('primary', { pressed: false, disabled: true })).toMatchObject({
      background: color.surface2,
      text: color.textMuted,
    });
    expect(buttonLook('secondary', { pressed: false, disabled: true }).border).toBe(color.divider);
  });

  it('zeigt den Druck bei stillen und Gefahr-Buttons auch ohne Farbe', () => {
    expect(buttonLook('quiet', { pressed: true }).shrink).toBe(true);
    expect(buttonLook('danger', { pressed: true }).shrink).toBe(true);
    expect(buttonLook('secondary', { pressed: true }).shrink).toBe(false);
  });
});

describe('fieldLook', () => {
  it('gibt jedem Zustand einen Rahmen, Fehler und Fokus den breiteren', () => {
    expect(fieldLook({})).toMatchObject({ borderColor: color.borderControl, borderWidth: 1 });
    expect(fieldLook({ raised: true }).borderColor).toBe(color.borderControlRaised);
    expect(fieldLook({ focused: true })).toMatchObject({
      borderColor: color.accent,
      borderWidth: 2,
    });
    expect(fieldLook({ error: true, focused: true })).toMatchObject({
      borderColor: color.error,
      borderWidth: 2,
    });
    expect(fieldLook({ disabled: true })).toMatchObject({
      borderColor: color.divider,
      backgroundColor: color.surface1,
    });
  });
});
