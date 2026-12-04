/** Offene Folge-Anfragen annehmen oder ablehnen. */
import type { FollowRequest } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { Body, Button, ErrorText, Loading, Screen } from '../../ui/components.tsx';

export default function RequestsScreen() {
  const [list, setList] = useState<FollowRequest[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<FollowRequest[]>('GET', '/follow-requests'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const decide = (userId: string, action: 'accept' | 'decline') => {
    setError('');
    network('POST', `/follow-requests/${userId}/${action}`)
      .then(load)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Folge-Anfragen' }} />
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Keine offenen Anfragen.</Body>
      ) : (
        list.map((request) => (
          <PersonRow
            key={request.userId}
            person={request}
            meta={`angefragt am ${formatShortDay(berlinDay(new Date(request.requestedAt)))}`}
          >
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                label="Annehmen"
                accessibilityLabel={`Anfrage von ${request.displayName} annehmen`}
                onPress={() => {
                  decide(request.userId, 'accept');
                }}
              />
              <Button
                label="Ablehnen"
                variant="secondary"
                accessibilityLabel={`Anfrage von ${request.displayName} ablehnen`}
                onPress={() => {
                  decide(request.userId, 'decline');
                }}
              />
            </View>
          </PersonRow>
        ))
      )}
    </Screen>
  );
}
