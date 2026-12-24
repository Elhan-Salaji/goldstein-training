/**
 * Kopf für Ansichten ohne Kopfzeile der Navigation: Zurück bzw. Schließen,
 * Titel, höchstens eine Aktion, darunter optional Kennzahlen.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IconButton } from './controls.tsx';
import type { IconName } from './icons.tsx';
import { color, space, stroke, type } from './theme.ts';

export function ScreenHeader({
  title,
  onBack,
  backLabel = 'Zurück',
  backIcon = 'back',
  leading,
  subtitle,
  action,
  children,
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
}) {
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <IconButton icon={backIcon} label={backLabel} onPress={onBack} />
        {leading}
        <View style={styles.text}>
          <Text
            role="heading"
            aria-level={1}
            style={[styles.title, leading !== undefined && styles.titleStart]}
            numberOfLines={2}
          >
            {title}
          </Text>
          {subtitle !== undefined && subtitle !== '' && (
            <Text style={[styles.subtitle, leading !== undefined && styles.titleStart]}>
              {subtitle}
            </Text>
          )}
        </View>
        {action}
      </View>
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
