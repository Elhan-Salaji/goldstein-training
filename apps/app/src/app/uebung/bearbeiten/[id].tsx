/** Eigene Übung bearbeiten (#143). Gemeinsame Übungen ändert nur der Admin-Bereich. */
import type { ExerciseDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { OwnExerciseForm } from '../../../exercises/OwnExerciseForm.tsx';
import { api, errorText } from '../../../lib/api.ts';
import { Loading, Screen } from '../../../ui/components.tsx';
import { LoadError } from '../../../ui/feedback.tsx';

export default function EditOwnExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [exercise, setExercise] = useState<ExerciseDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<ExerciseDetail>('GET', `/exercises/${id}`)
      .then((detail) => {
        if (detail.own) setExercise(detail);
        else setError('Nur eigene Übungen lassen sich hier bearbeiten.');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(`/uebung/${id}`);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Übung bearbeiten' }} />
      {exercise === null ? (
        error === '' ? (
          <Loading />
        ) : (
          <LoadError message={error} />
        )
      ) : (
        <OwnExerciseForm exercise={exercise} onSaved={back} onCancel={back} />
      )}
    </Screen>
  );
}
