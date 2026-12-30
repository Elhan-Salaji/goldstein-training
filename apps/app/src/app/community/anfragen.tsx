/** Offene Folge-Anfragen annehmen oder ablehnen. */
import type { FollowRequest } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { CardList } from '../../ui/Card.tsx';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { Button, Loading, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { moveFocus } from '../../ui/a11y.ts';
import { ConfirmPanel, EmptyState, LoadError } from '../../ui/feedback.tsx';
import { useConfirm } from '../../ui/use-confirm.ts';
import { usePending } from '../../ui/use-pending.ts';

export default function RequestsScreen() {
  const [list, setList] = useState<FollowRequest[] | null>(null);
  const [error, setError] = useState('');
  const confirm = useConfirm((request: FollowRequest) => request.userId);
  const results = useRef<ViewInstance>(null);
  const pending = usePending();

  const load = useCallback(async () => {
    setList(await network<FollowRequest[]>('GET', '/follow-requests'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const decide = (userId: string, action: 'accept' | 'decline') => {
    pending.run(userId, async () => {
      setError('');
      try {
        await network('POST', `/follow-requests/${userId}/${action}`);
        await load();
      } catch (caught) {
        setError(errorText(caught));
      }
      // Die Zeile verschwindet samt Button: Fokus auf die Liste.
      moveFocus(results.current);
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Folge-Anfragen' }} />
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
          text={`Anfrage von ${confirm.target.displayName} ablehnen? Folgen kann dir die Person dann nur nach einer neuen Anfrage.`}
          confirmLabel="Anfrage ablehnen"
          cancelLabel="Behalten"
          onConfirm={() => {
            if (confirm.target === null) return;
            const { userId } = confirm.target;
            confirm.done();
            // Die Rückfrage verschwindet: Fokus auf die Liste.
            moveFocus(results.current);
            decide(userId, 'decline');
          }}
          onCancel={confirm.cancel}
        />
      )}
      <View ref={results} {...({ tabIndex: -1 } as object)}>
        <SettledRows count={list?.length}>
          {list === null ? (
            error === '' && <Loading />
          ) : list.length === 0 ? (
            <EmptyState icon="community">Keine offenen Anfragen.</EmptyState>
          ) : (
            <CardList>
              {list.map((request) => (
                <PersonRow
                  key={request.userId}
                  person={request}
                  meta={`angefragt am ${formatShortDay(berlinDay(new Date(request.requestedAt)))}`}
                >
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      label="Annehmen"
                      accessibilityLabel={`Anfrage von ${request.displayName} annehmen`}
                      busy={pending.isPending(request.userId)}
                      onPress={() => {
                        decide(request.userId, 'accept');
                      }}
                    />
                    <Button
                      {...(confirm.isAsked(request.userId) ? { ref: confirm.trigger } : {})}
                      label="Ablehnen"
                      variant="secondary"
                      accessibilityLabel={`Anfrage von ${request.displayName} ablehnen`}
                      disabled={pending.isPending(request.userId)}
                      onPress={() => {
                        confirm.ask(request);
                      }}
                    />
                  </View>
                </PersonRow>
              ))}
            </CardList>
          )}
        </SettledRows>
      </View>
    </Screen>
  );
}
