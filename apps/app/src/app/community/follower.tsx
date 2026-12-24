/** Eigene Follower ansehen und entfernen. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { CardList } from '../../ui/Card.tsx';
import { Button, Loading, Screen } from '../../ui/components.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';

export default function FollowersScreen() {
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<Person[]>('GET', '/followers'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Follower' }} />
      <LoadError
        message={error}
        onRetry={
          list === null
            ? () => {
                setError('');
                load().catch((caught: unknown) => {
                  setError(errorText(caught));
                });
              }
            : undefined
        }
      />
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon="community">Dir folgt noch niemand.</EmptyState>
      ) : (
        <CardList>
          {list.map((person) => (
            <PersonRow key={person.userId} person={person}>
              <Button
                label="Entfernen"
                variant="secondary"
                accessibilityLabel={`${person.displayName} als Follower entfernen`}
                onPress={() => {
                  setError('');
                  network('DELETE', `/followers/${person.userId}`)
                    .then(load)
                    .catch((caught: unknown) => {
                      setError(errorText(caught));
                    });
                }}
              />
            </PersonRow>
          ))}
        </CardList>
      )}
    </Screen>
  );
}
