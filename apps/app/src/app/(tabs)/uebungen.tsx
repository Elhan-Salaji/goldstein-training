import { router } from 'expo-router';
import { ExerciseSearch } from '../../exercises/ExerciseSearch.tsx';
import { Button, Heading, Screen } from '../../ui/components.tsx';

export default function ExercisesTab() {
  return (
    <Screen>
      <Heading>Übungen</Heading>
      <Button
        label="Übung erstellen"
        variant="secondary"
        stretch
        compact
        icon="plus"
        onPress={() => {
          router.push('/uebung/neu');
        }}
      />
      <ExerciseSearch
        onSelect={(exercise) => {
          router.push(`/uebung/${exercise.id}`);
        }}
      />
    </Screen>
  );
}
