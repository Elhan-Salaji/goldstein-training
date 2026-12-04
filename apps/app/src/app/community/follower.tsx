/** Eigene Follower ansehen und entfernen. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { Body, Button, ErrorText, Loading, Screen } from '../../ui/components.tsx';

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
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Dir folgt noch niemand.</Body>
      ) : (
        list.map((person) => (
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
        ))
      )}
    </Screen>
  );
}
