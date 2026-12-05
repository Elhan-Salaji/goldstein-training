/** Vollbild-Auswahl einer Übung, z. B. „Übung hinzufügen“ im Workout und im Routinen-Editor. */
import type { ExerciseSummary } from '@gt/contracts';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, colors } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { ExerciseSearch } from './ExerciseSearch.tsx';
import { OwnExerciseForm } from './OwnExerciseForm.tsx';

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
  // Eigene Übung direkt hier anlegen und gleich übernehmen (#143).
  const [creating, setCreating] = useState(false);
  const close = () => {
    setCreating(false);
    onClose();
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable role="button" aria-label="Schließen" onPress={close} style={styles.iconButton}>
            <Icon name="close" color={colors.text} />
          </Pressable>
          <Text role="heading" aria-level={1} style={styles.title}>
            {creating ? 'Übung erstellen' : 'Übung hinzufügen'}
          </Text>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.main}>
          <View style={styles.column}>
            {visible && creating && (
              <OwnExerciseForm
                onSaved={(saved) => {
                  setCreating(false);
                  onSelect(saved);
                }}
                onCancel={() => {
                  setCreating(false);
                }}
              />
            )}
            {visible && !creating && (
              <View style={{ gap: 12 }}>
                {/* Kunden sehen die eigenen Übungen ihres Trainers nicht, deshalb nicht bei scope global. */}
                {scope === 'all' && (
                  <Button
                    label="Eigene Übung erstellen"
                    variant="secondary"
                    onPress={() => {
                      setCreating(true);
                    }}
                  />
                )}
                <ExerciseSearch onSelect={onSelect} scope={scope} />
              </View>
            )}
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
