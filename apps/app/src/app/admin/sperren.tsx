/** Gesperrte Konten (#105) mit Grund, Sperre aufheben. */
import type { Ban } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { Body, Button, colors, ErrorText, Heading, Loading, Screen } from '../../ui/components.tsx';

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
      <View style={styles.header}>
        <Heading>Sperren</Heading>
        <Button
          label="Meldungen"
          variant="secondary"
          onPress={() => {
            router.push('/admin/meldungen');
          }}
        />
      </View>
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Kein Konto gesperrt.</Body>
      ) : (
        list.map((ban) => {
          const name = ban.user.username === '' ? ban.user.displayName : `@${ban.user.username}`;
          return (
            <View key={ban.user.userId} style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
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
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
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
