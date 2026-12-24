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
  action,
  children,
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
  backIcon?: IconName;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <IconButton icon={backIcon} label={backLabel} onPress={onBack} />
        <Text role="heading" aria-level={1} style={styles.title} numberOfLines={2}>
          {title}
        </Text>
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
  title: { ...type.h3, color: color.textPrimary, flex: 1, textAlign: 'center' },
});
