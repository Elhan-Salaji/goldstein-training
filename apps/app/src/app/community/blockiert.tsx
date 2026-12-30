/** Blockierte Personen, Blockierung aufheben. Follows kommen danach nicht von selbst zurück. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { PersonRow } from '../../community/PersonRow.tsx';
import { ReportNotice } from '../../community/ReportNotice.tsx';
import { errorText, network } from '../../lib/api.ts';
import { CardList } from '../../ui/Card.tsx';
import { Body, Button, Loading, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { moveFocus, rememberFocus } from '../../ui/a11y.ts';
import { usePending } from '../../ui/use-pending.ts';

export default function BlockedScreen() {
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const results = useRef<ViewInstance>(null);
  const pending = usePending();
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    setList(await network<Person[]>('GET', '/blocks'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const unblock = ({ userId, displayName }: Person) => {
    const restoreFocus = rememberFocus();
    pending.run(userId, async () => {
      setError('');
      try {
        await network('DELETE', `/profiles/${userId}/block`);
        await load();
        setDone(`Blockierung von ${displayName} aufgehoben.`);
        // Die Zeile verschwindet samt Button: Fokus auf die Liste.
        moveFocus(results.current);
      } catch (caught) {
        setError(errorText(caught));
        restoreFocus();
      }
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Blockierte Personen' }} />
      <Body muted>Blockierte sehen nichts von dir und du nichts von ihnen.</Body>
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
      <View
        ref={results}
        role="group"
        aria-label="Blockierte Personen"
        {...({ tabIndex: -1 } as object)}
      >
        <SettledRows count={list?.length}>
          {list === null ? (
            error === '' && <Loading />
          ) : list.length === 0 ? (
            <EmptyState icon="community">Du hast niemanden blockiert.</EmptyState>
          ) : (
            <CardList>
              {list.map((person) => (
                <PersonRow key={person.userId} person={person} link={false}>
                  <Button
                    label="Aufheben"
                    variant="secondary"
                    accessibilityLabel={`Blockierung von ${person.displayName} aufheben`}
                    busy={pending.isPending(person.userId)}
                    onPress={() => {
                      unblock(person);
                    }}
                  />
                </PersonRow>
              ))}
            </CardList>
          )}
        </SettledRows>
      </View>
      {/* Unter der Liste: Darüber verschöbe die Meldung die Zeilen unter dem Finger. */}
      {done !== '' && <ReportNotice kind="success" text={done} scroll={false} />}
    </Screen>
  );
}
