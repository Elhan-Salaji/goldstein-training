/** Gesperrte Konten (#105) mit Grund, Sperre aufheben. */
import type { Ban } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, type TextInstance, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { CardList } from '../../ui/Card.tsx';
import { Button, Heading, Loading, Row, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { color, space, type } from '../../ui/theme.ts';
import { ReportNotice } from '../../community/ReportNotice.tsx';
import { moveFocus, rememberFocus } from '../../ui/a11y.ts';
import { usePending } from '../../ui/use-pending.ts';

export default function BansScreen() {
  const [list, setList] = useState<Ban[] | null>(null);
  const [error, setError] = useState('');
  const heading = useRef<TextInstance>(null);
  const pending = usePending();
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    setList(await network<Ban[]>('GET', '/admin/bans'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const lift = (userId: string, name: string) => {
    const restoreFocus = rememberFocus();
    pending.run(userId, async () => {
      setError('');
      try {
        await network('DELETE', `/admin/bans/${userId}`);
        await load();
        setDone(`Sperre von ${name} aufgehoben.`);
        // Die Zeile verschwindet samt Button: Fokus auf die Überschrift.
        moveFocus(heading.current);
      } catch (caught) {
        setError(errorText(caught));
        restoreFocus();
      }
    });
  };

  return (
    <Screen wide>
      <Heading ref={heading}>Sperren</Heading>
      <Row>
        <Button
          label="Meldungen"
          variant="secondary"
          onPress={() => {
            router.push('/admin/meldungen');
          }}
        />
      </Row>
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
      <SettledRows count={list?.length}>
        {list === null ? (
          error === '' && <Loading />
        ) : list.length === 0 ? (
          <EmptyState icon="check">Kein Konto gesperrt.</EmptyState>
        ) : (
          <CardList>
            {list.map((ban) => {
              const name =
                ban.user.username === '' ? ban.user.displayName : `@${ban.user.username}`;
              return (
                <View key={ban.user.userId} style={styles.row}>
                  <View style={styles.text}>
                    <Text style={styles.name}>{name}</Text>
                    <Text style={styles.meta}>
                      seit {formatShortDay(berlinDay(new Date(ban.createdAt)))} · {ban.reason}
                    </Text>
                  </View>
                  <Button
                    label="Aufheben"
                    variant="secondary"
                    accessibilityLabel={`Sperre von ${name} aufheben`}
                    busy={pending.isPending(ban.user.userId)}
                    onPress={() => {
                      lift(ban.user.userId, name);
                    }}
                  />
                </View>
              );
            })}
          </CardList>
        )}
      </SettledRows>
      {/* Unter der Liste: Darüber verschöbe die Meldung die Zeilen unter dem Finger. */}
      {done !== '' && <ReportNotice kind="success" text={done} scroll={false} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  },
  text: { flexGrow: 1, flexBasis: 180, gap: space[1] },
  name: { ...type.bodyStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
