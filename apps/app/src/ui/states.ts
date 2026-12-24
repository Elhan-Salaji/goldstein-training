/**
 * Zustände und daraus folgende Farben der Bausteine, getrennt von der
 * Darstellung, damit sie sich ohne Oberfläche prüfen lassen.
 */
import type { PressableStateCallbackType } from 'react-native';
import { UNREACHABLE } from '../lib/errors.ts';
import { color } from './theme.ts';

export interface PressState {
  pressed: boolean;
  /** Nur im Browser gesetzt. */
  hovered?: boolean;
}

/** React Native Web reicht zusätzlich `hovered` durch, die Typen kennen nur `pressed`. */
export const pressState = (state: PressableStateCallbackType): PressState => state as PressState;

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

export interface ButtonLook {
  background: string;
  border: string;
  text: string;
  /** Leicht verkleinert, wo die Farbe allein den Druck nicht zeigt. */
  shrink: boolean;
}

const NONE = 'transparent';

export function buttonLook(
  variant: ButtonVariant,
  { pressed, hovered = false, disabled = false }: PressState & { disabled?: boolean },
): ButtonLook {
  const look = (background: string, border: string, text: string): ButtonLook => ({
    background,
    border,
    text,
    shrink: pressed && !disabled && (variant === 'quiet' || variant === 'danger'),
  });
  if (disabled) {
    if (variant === 'primary') return look(color.surface2, color.surface2, color.textMuted);
    return look(NONE, variant === 'quiet' ? NONE : color.divider, color.textMuted);
  }
  switch (variant) {
    case 'primary': {
      const fill = pressed ? color.accentPressed : hovered ? color.accentHover : color.accent;
      return look(fill, fill, color.onAccent);
    }
    case 'secondary':
      if (pressed) return look(color.accentSurface, color.accent, color.textPrimary);
      if (hovered) return look(color.surface2, color.accent, color.textPrimary);
      return look(NONE, color.borderControl, color.textPrimary);
    case 'quiet':
      return look(pressed || hovered ? color.surface2 : NONE, NONE, color.accent);
    case 'danger':
      return look(pressed || hovered ? color.errorSurface : NONE, color.error, color.error);
  }
}

/** Farbe des Spinners im ladenden Button. */
export const spinnerColor: Record<ButtonVariant, string> = {
  primary: color.onAccent,
  secondary: color.textPrimary,
  quiet: color.accent,
  danger: color.error,
};

export interface FieldState {
  error?: boolean;
  focused?: boolean;
  hovered?: boolean;
  disabled?: boolean;
  /** Auf surface2 oder accentSurface braucht es den helleren Rahmen. */
  raised?: boolean;
}

/** Rahmen und Fläche von Eingabefeldern und Auswahlfeldern. */
export function fieldLook({ error, focused, hovered, disabled, raised }: FieldState): {
  borderColor: string;
  borderWidth: number;
  backgroundColor: string;
} {
  const thin = (borderColor: string) => ({
    borderColor,
    borderWidth: 1,
    backgroundColor: color.background,
  });
  if (disabled) return { ...thin(color.divider), backgroundColor: color.surface1 };
  if (error) return { ...thin(color.error), borderWidth: 2 };
  if (focused) return { ...thin(color.accent), borderWidth: 2 };
  if (hovered) return thin(color.textMuted);
  return thin(raised ? color.borderControlRaised : color.borderControl);
}

/** Fehlt nur das Netz, ist das ein Hinweis „offline“, sonst ein Fehler. */
export const noticeKind = (message: string): 'offline' | 'error' =>
  message === UNREACHABLE ? 'offline' : 'error';
