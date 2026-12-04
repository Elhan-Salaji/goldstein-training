/** Routinen: starten, bearbeiten oder neu anlegen. */
import type { RoutineSummary } from '@gt/contracts';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../../lib/api.ts';
import { Body, Button, colors, ErrorText, Loading, Screen } from '../../ui/components.tsx';
import { startWorkout } from '../../workout/start.ts';

export default function RoutineListScreen() {
  const [list, setList] = useState<RoutineSummary[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      api<RoutineSummary[]>('GET', '/routines')
        .then(setList)
        .catch((caught: unknown) => {
          setError(errorText(caught));
        });
    }, []),
  );

  const start = (routineId: string) => {
    setBusy(routineId);
    setError('');
    startWorkout(routineId)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Routinen' }} />
      <Button
        label="Neue Routine"
        onPress={() => {
          router.push('/routinen/neu');
        }}
      />
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Du hast noch keine Routine.</Body>
      ) : (
        list.map((routine) => (
          <View key={routine.id} style={styles.row}>
            <Pressable
              role="link"
              aria-label={`${routine.name} bearbeiten`}
              onPress={() => {
                router.push(`/routinen/${routine.id}`);
              }}
              style={{ flex: 1, gap: 2 }}
            >
              <Text style={styles.name}>{routine.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {routine.assignedByTrainer ? 'Vom Trainer · ' : ''}
                {routine.exerciseNames.length === 0
                  ? 'Noch keine Übungen'
                  : routine.exerciseNames.join(', ')}
              </Text>
            </Pressable>
            <Button
              label="Starten"
              variant="secondary"
              busy={busy === routine.id}
              onPress={() => {
                start(routine.id);
              }}
            />
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
});
