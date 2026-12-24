/**
 * Zentrale Gestaltungswerte der App: Farben, Maße und Schriftstile aus `theme`
 * in packages/design-tokens. Das Gewicht steckt im Familiennamen der Schrift,
 * deshalb kommt in den Stilen kein Gewicht vor.
 */
import { theme } from '@gt/design-tokens';
import { Platform, type TextStyle } from 'react-native';

export const { color, space, radius, stroke, size, focusRing } = theme;

/** `narrow`: Darunter rückt Nebensächliches unter die Zeile, damit Zahlen und Titel passen. */
export const layout = { ...theme.layout, narrow: 400 } as const;

/** Im Browser braucht es einen Rückfall, sonst fällt ein Ladefehler auf eine Serifenschrift. */
const family = (name: string): string =>
  Platform.OS === 'web' ? `${name}, system-ui, sans-serif` : name;

export const font = {
  headingSemiBold: family(theme.font.app.headingSemiBold),
  headingBold: family(theme.font.app.headingBold),
  body: family(theme.font.app.body),
  bodyMedium: family(theme.font.app.bodyMedium),
  bodySemiBold: family(theme.font.app.bodySemiBold),
} as const;

type Variant = Exclude<keyof typeof theme.type, 'display'>;

function textStyle(variant: Variant, fontFamily: string): TextStyle {
  const spec = theme.type[variant];
  return {
    fontFamily,
    fontSize: spec.app.size,
    lineHeight: spec.app.line,
    ...(spec.uppercase ? { textTransform: 'uppercase' as const } : {}),
    ...(spec.trackingEm === 0 ? {} : { letterSpacing: spec.app.size * spec.trackingEm }),
  };
}

const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

export const type = {
  h1: textStyle('h1', font.headingBold),
  h2: textStyle('h2', font.headingBold),
  h3: textStyle('h3', font.headingSemiBold),
  body: textStyle('body', font.body),
  bodyStrong: textStyle('body', font.bodySemiBold),
  bodySmall: textStyle('bodySmall', font.body),
  bodySmallStrong: textStyle('bodySmall', font.bodySemiBold),
  caption: textStyle('caption', font.bodyMedium),
  captionStrong: textStyle('caption', font.bodySemiBold),
  overline: textStyle('overline', font.bodySemiBold),
  button: textStyle('button', font.headingBold),
  data: { ...textStyle('data', font.bodyMedium), ...tabular },
  dataLarge: { ...textStyle('dataLarge', font.bodySemiBold), ...tabular },
} as const;
