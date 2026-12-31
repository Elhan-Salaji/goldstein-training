/** Rahmen aller Überlagerungen von unten: Abdunklung, Fläche, Rand, Titel. */
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from './a11y.ts';
import { holdFocus } from './overlay.ts';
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
  const release = useRef<(() => void) | null>(null);
  const closed = useCallback(() => {
    release.current?.();
    release.current = null;
  }, []);
  useEffect(() => {
    if (visible) release.current ??= holdFocus();
    // Android meldet das Ende nicht (kein onDismiss).
    else if (Platform.OS === 'android') closed();
  }, [visible, closed]);
  useEffect(() => closed, [closed]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : animation}
      onRequestClose={onClose}
      onDismiss={closed}
      {...({ 'aria-label': title ?? undefined } as object)}
    >
      {/* iOS: Die Tastatur verdeckt sonst Felder und Knöpfe am unteren Rand. */}
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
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
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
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
