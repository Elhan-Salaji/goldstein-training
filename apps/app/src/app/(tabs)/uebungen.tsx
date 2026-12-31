import { router } from 'expo-router';
import { ExerciseSearch } from '../../exercises/ExerciseSearch.tsx';
import { Heading, Screen } from '../../ui/components.tsx';
import { IconButton } from '../../ui/controls.tsx';

export default function ExercisesTab() {
  return (
    <Screen>
      <Heading
        action={
          <IconButton
            icon="plus"
            label="Übung erstellen"
            onPress={() => {
              router.push('/uebung/neu');
            }}
          />
        }
      >
        Übungen
      </Heading>
      <ExerciseSearch
        onSelect={(exercise) => {
          router.push(`/uebung/${exercise.id}`);
        }}
      />
    </Screen>
  );
}
