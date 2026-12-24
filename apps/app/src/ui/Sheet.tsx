/** Rahmen aller Überlagerungen von unten: Abdunklung, Fläche, Rand, Titel. */
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from './a11y.ts';
import { color, layout, radius, space, stroke, type } from './theme.ts';

export function Sheet({
  visible,
  title,
  animation,
  onClose,
  children,
}: {
  visible: boolean;
  title: string | null;
  animation: 'fade' | 'slide';
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : animation}
      onRequestClose={onClose}
      {...({ 'aria-label': title ?? undefined } as object)}
    >
      {/* Tippfläche zum Schließen, mit Tastatur schließen Escape und der Button im Blatt. */}
      <Pressable
        role="button"
        tabIndex={-1}
        aria-label="Schließen"
        style={styles.backdrop}
        onPress={onClose}
      />
      <View style={[styles.sheet, { paddingBottom: space[4] + insets.bottom }]}>
        <Text role="heading" aria-level={2} style={styles.title}>
          {title}
        </Text>
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: color.scrim },
  sheet: {
    backgroundColor: color.surface2,
    borderWidth: stroke.thin,
    borderBottomWidth: 0,
    borderColor: color.borderControlRaised,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: space[4],
    paddingHorizontal: space[4],
    gap: space[3],
    width: '100%',
    maxWidth: layout.appColumnForm,
    maxHeight: '80%',
    alignSelf: 'center',
  },
  title: { ...type.h3, color: color.textPrimary },
});
