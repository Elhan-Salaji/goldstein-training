/** Auswahl von unten: Titel, Aktionen, Abbrechen. Für „…“-Menüs in Listen. */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './components.tsx';

export interface SheetAction {
  label: string;
  onPress: () => void;
  danger?: boolean;
  /** Aktueller Zustand, z. B. der Ordner, in dem die Routine liegt. */
  selected?: boolean;
}

export function ActionSheet({
  title,
  actions,
  onClose,
}: {
  /** null: geschlossen. */
  title: string | null;
  actions: readonly SheetAction[];
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={title !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable aria-label="Schließen" style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <Text role="heading" style={styles.title}>
          {title}
        </Text>
        {actions.map((action) => (
          <Pressable
            key={action.label}
            role="button"
            aria-selected={action.selected === true}
            onPress={() => {
              onClose();
              action.onPress();
            }}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
          >
            <Text
              style={[
                styles.actionText,
                action.danger === true && { color: colors.danger },
                action.selected === true && { color: colors.accent },
              ]}
            >
              {action.selected === true ? `${action.label} ✓` : action.label}
            </Text>
          </Pressable>
        ))}
        <Pressable role="button" onPress={onClose} style={styles.action}>
          <Text style={[styles.actionText, { color: colors.muted }]}>Abbrechen</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: colors.surface,
    paddingTop: 16,
    paddingHorizontal: 20,
    gap: 4,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  title: {
    color: colors.muted,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    paddingBottom: 8,
  },
  action: { minHeight: 48, justifyContent: 'center' },
  actionText: { color: colors.text, fontSize: 16 },
});
