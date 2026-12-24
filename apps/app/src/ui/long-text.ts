/** Lange Namen brechen vollständig um, notfalls mit Trennstrich, statt mit „…“ zu enden. */
import { Platform, type TextProps, type TextStyle } from 'react-native';

export const longTextProps: TextProps = {
  android_hyphenationFrequency: 'full',
  lineBreakStrategyIOS: 'standard',
};

export const longTextStyle = (
  Platform.OS === 'web' ? { hyphens: 'auto', overflowWrap: 'anywhere' } : {}
) as TextStyle;
