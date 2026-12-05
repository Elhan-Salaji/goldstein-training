/** Eigene Übung anlegen (#143), erreichbar aus dem Reiter Übungen. */
import { router, Stack } from 'expo-router';
import { OwnExerciseForm } from '../../exercises/OwnExerciseForm.tsx';
import { Screen } from '../../ui/components.tsx';

export default function NewOwnExerciseScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Übung erstellen' }} />
      <OwnExerciseForm
        onSaved={(saved) => {
          router.replace(`/uebung/${saved.id}`);
        }}
        onCancel={() => {
          router.back();
        }}
      />
    </Screen>
  );
}
