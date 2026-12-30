/** Vollbild-Auswahl einer Übung, z. B. „Übung hinzufügen“ im Workout und im Routinen-Editor. */
import type { ExerciseSummary } from '@gt/contracts';
import { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../ui/components.tsx';
import { useReducedMotion } from '../ui/a11y.ts';
import { ScreenHeader } from '../ui/ScreenHeader.tsx';
import { color, layout, space } from '../ui/theme.ts';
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
  const reducedMotion = useReducedMotion();
  // Eigene Übung direkt hier anlegen und gleich übernehmen (#143).
  const [creating, setCreating] = useState(false);
  const close = () => {
    setCreating(false);
    onClose();
  };
  return (
    <Modal
      visible={visible}
      // Im Web ohne Ausblenden: Erst danach gäbe die Überlagerung den Fokus zurück und
      // zöge ihn aus einem Feld, in das schon getippt wird.
      animationType={reducedMotion || (Platform.OS === 'web' && !visible) ? 'none' : 'slide'}
      onRequestClose={close}
    >
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScreenHeader
          title={creating ? 'Übung erstellen' : 'Übung hinzufügen'}
          onBack={close}
          backLabel="Schließen"
          backIcon="close"
          level={2}
        />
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
              <View style={styles.content}>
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
  screen: { flex: 1, backgroundColor: color.background },
  main: { padding: space[4], alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.appColumnForm },
  content: { gap: space[4] },
});
