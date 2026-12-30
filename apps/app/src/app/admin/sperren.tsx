/** Gesperrte Konten (#105) mit Grund, Sperre aufheben. */
import type { Ban } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { CardList } from '../../ui/Card.tsx';
import { Button, Heading, Loading, Row, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { color, space, type } from '../../ui/theme.ts';

export default function BansScreen() {
  const [list, setList] = useState<Ban[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<Ban[]>('GET', '/admin/bans'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  return (
    <Screen wide>
      <Heading>Sperren</Heading>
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
                    onPress={() => {
                      setError('');
                      network('DELETE', `/admin/bans/${ban.user.userId}`)
                        .then(load)
                        .catch((caught: unknown) => {
                          setError(errorText(caught));
                        });
                    }}
                  />
                </View>
              );
            })}
          </CardList>
        )}
      </SettledRows>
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
