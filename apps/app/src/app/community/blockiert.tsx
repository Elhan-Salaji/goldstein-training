/** Blockierte Personen, Blockierung aufheben. Follows kommen danach nicht von selbst zurück. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { Body, Button, ErrorText, Loading, Screen } from '../../ui/components.tsx';

export default function BlockedScreen() {
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<Person[]>('GET', '/blocks'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Blockierte Personen' }} />
      <Body muted>Blockierte sehen nichts von dir und du nichts von ihnen.</Body>
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Du hast niemanden blockiert.</Body>
      ) : (
        list.map((person) => (
          <PersonRow key={person.userId} person={person} link={false}>
            <Button
              label="Aufheben"
              variant="secondary"
              accessibilityLabel={`Blockierung von ${person.displayName} aufheben`}
              onPress={() => {
                setError('');
                network('DELETE', `/profiles/${person.userId}/block`)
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
