/** Funktionen ein- und ausschalten (#110), z. B. Körpermaße zum Start aus. */
import { FEATURE_LABELS, type FeatureFlag } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { useSession } from '../../lib/session.tsx';
import { Body, Button, colors, ErrorText, Heading, Loading, Screen } from '../../ui/components.tsx';

export default function FeaturesScreen() {
  const { refresh } = useSession();
  const [list, setList] = useState<FeatureFlag[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<FeatureFlag[]>('GET', '/admin/features'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const toggle = (flag: FeatureFlag) => {
    setBusy(flag.key);
    setError('');
    network('PUT', `/admin/features/${flag.key}`, { enabled: !flag.enabled })
      // Auch der eigene Stand in /me ändert sich, z. B. der Eintrag im Profil.
      .then(async () => {
        await load();
        await refresh();
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy('');
      });
  };

  return (
    <Screen wide>
      <View style={styles.header}>
        <Heading>Funktionen</Heading>
        <Button
          label="Übungen"
          variant="secondary"
          onPress={() => {
            router.push('/admin/uebungen');
          }}
        />
      </View>
      <Body muted>
        Abgeschaltete Funktionen verschwinden für alle aus der App. Wer schon Daten eingetragen hat,
        kann sie weiter ansehen und löschen.
      </Body>
      <ErrorText>{error}</ErrorText>
      {list === null
        ? error === '' && <Loading />
        : list.map((flag) => (
            <View key={flag.key} style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>
                  {FEATURE_LABELS[flag.key]}: {flag.enabled ? 'an' : 'aus'}
                </Text>
                <Text style={styles.meta}>{flag.description}</Text>
              </View>
              <Button
                label={flag.enabled ? 'Ausschalten' : 'Einschalten'}
                variant={flag.enabled ? 'secondary' : 'primary'}
                busy={busy === flag.key}
                onPress={() => {
                  toggle(flag);
                }}
              />
            </View>
          ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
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
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13 },
});
