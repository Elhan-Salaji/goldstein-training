/**
 * Kopf für Ansichten ohne Kopfzeile der Navigation: Zurück bzw. Schließen,
 * Titel, höchstens eine Aktion, darunter optional Kennzahlen.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { IconButton } from './controls.tsx';
import type { IconName } from './icons.tsx';
import { longTextProps, longTextStyle } from './long-text.ts';
import { color, layout, space, stroke, type } from './theme.ts';

/** Bis hierhin passt ein Titel auch bei 320 px zwischen die Buttons. */
const SHORT_TITLE = 16;

export function ScreenHeader({
  title,
  onBack,
  backLabel = 'Zurück',
  backIcon = 'back',
  leading,
  subtitle,
  action,
  children,
  level = 1,
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
  backIcon?: IconName;
  /** Vor dem Titel, z. B. das Übungsbild. Der Titel steht dann linksbündig. */
  leading?: ReactNode;
  subtitle?: string;
  action?: ReactNode;
  children?: ReactNode;
  /** 2 in einer Überlagerung, die Ansicht darunter behält ihre Überschrift. */
  level?: 1 | 2;
}) {
  // Schmal bliebe neben Bild oder Aktion kein Platz für lange Titel: eigene Zeile.
  const narrow = useWindowDimensions().width < layout.narrow;
  const stacked =
    narrow && (leading !== undefined || (action !== undefined && title.length > SHORT_TITLE));
  const titleBlock = (
    <View style={styles.text}>
      <Text
        role="heading"
        aria-level={level}
        {...longTextProps}
        style={[styles.title, leading !== undefined && styles.titleStart, longTextStyle]}
      >
        {title}
      </Text>
      {subtitle !== undefined && subtitle !== '' && (
        <Text style={[styles.subtitle, leading !== undefined && styles.titleStart]}>
          {subtitle}
        </Text>
      )}
    </View>
  );
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <IconButton icon={backIcon} label={backLabel} onPress={onBack} />
        {stacked ? (
          <View style={styles.text} />
        ) : (
          <>
            {leading}
            {titleBlock}
          </>
        )}
        {action}
      </View>
      {stacked && (
        <View style={styles.row}>
          {leading}
          {titleBlock}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: space[2],
    paddingVertical: space[2],
    paddingHorizontal: space[4],
    backgroundColor: color.background,
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.divider,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  text: { flex: 1, gap: space[1] },
  title: { ...type.h3, color: color.textPrimary, textAlign: 'center' },
  titleStart: { textAlign: 'left' },
  subtitle: { ...type.bodySmall, color: color.textMuted, textAlign: 'center' },
});
