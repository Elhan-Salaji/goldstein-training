/** Eigene Follower ansehen und entfernen. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { CardList } from '../../ui/Card.tsx';
import { Button, Loading, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { moveFocus } from '../../ui/a11y.ts';
import { ConfirmPanel, EmptyState, LoadError } from '../../ui/feedback.tsx';
import { useConfirm } from '../../ui/use-confirm.ts';

export default function FollowersScreen() {
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const confirm = useConfirm((person: Person) => person.userId);
  const results = useRef<ViewInstance>(null);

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
      {confirm.target !== null && (
        <ConfirmPanel
          key={confirm.round}
          text={`${confirm.target.displayName} als Follower entfernen? Um dir wieder zu folgen, ist eine neue Anfrage oder ein öffentliches Profil nötig.`}
          confirmLabel="Follower entfernen"
          cancelLabel="Behalten"
          onConfirm={() => {
            if (confirm.target === null) return;
            const { userId } = confirm.target;
            confirm.done();
            // Die Zeile verschwindet: Fokus auf die Liste.
            moveFocus(results.current);
            setError('');
            network('DELETE', `/followers/${userId}`)
              .then(load)
              .catch((caught: unknown) => {
                setError(errorText(caught));
              });
          }}
          onCancel={confirm.cancel}
        />
      )}
      <View ref={results} {...({ tabIndex: -1 } as object)}>
        <SettledRows count={list?.length}>
          {list === null ? (
            error === '' && <Loading />
          ) : list.length === 0 ? (
            <EmptyState icon="community">Dir folgt noch niemand.</EmptyState>
          ) : (
            <CardList>
              {list.map((person) => (
                <PersonRow key={person.userId} person={person}>
                  <Button
                    {...(confirm.isAsked(person.userId) ? { ref: confirm.trigger } : {})}
                    label="Entfernen"
                    variant="secondary"
                    accessibilityLabel={`${person.displayName} als Follower entfernen`}
                    onPress={() => {
                      confirm.ask(person);
                    }}
                  />
                </PersonRow>
              ))}
            </CardList>
          )}
        </SettledRows>
      </View>
    </Screen>
  );
}
