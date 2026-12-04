/** Vollbild-Auswahl einer Übung, z. B. „Übung hinzufügen“ im Workout und im Routinen-Editor. */
import type { ExerciseSummary } from '@gt/contracts';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { ExerciseSearch } from './ExerciseSearch.tsx';

export function ExercisePicker({
  visible,
  onClose,
  onSelect,
  scope = 'all',
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (exercise: ExerciseSummary) => void;
  scope?: 'all' | 'global';
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable
            role="button"
            aria-label="Schließen"
            onPress={onClose}
            style={styles.iconButton}
          >
            <Icon name="close" color={colors.text} />
          </Pressable>
          <Text role="heading" aria-level={1} style={styles.title}>
            Übung hinzufügen
          </Text>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.main}>
          <View style={styles.column}>
            {visible && <ExerciseSearch onSelect={onSelect} scope={scope} />}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  main: { padding: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 640 },
});
