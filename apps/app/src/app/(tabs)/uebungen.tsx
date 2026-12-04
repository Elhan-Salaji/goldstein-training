import { router } from 'expo-router';
import { ExerciseSearch } from '../../exercises/ExerciseSearch.tsx';
import { Heading, Screen } from '../../ui/components.tsx';

export default function ExercisesTab() {
  return (
    <Screen>
      <Heading>Übungen</Heading>
      <ExerciseSearch
        onSelect={(exercise) => {
          router.push(`/uebung/${exercise.id}`);
        }}
      />
    </Screen>
  );
}
