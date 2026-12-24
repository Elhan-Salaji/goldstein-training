/** Funktionen ein- und ausschalten (#110), z. B. Körpermaße zum Start aus. */
import { FEATURE_LABELS, type FeatureFlag } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { useSession } from '../../lib/session.tsx';
import { CardList } from '../../ui/Card.tsx';
import { Body, Button, Heading, Loading, Row, Screen } from '../../ui/components.tsx';
import { LoadError } from '../../ui/feedback.tsx';
import { color, space, type } from '../../ui/theme.ts';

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
      <Heading>Funktionen</Heading>
      <Row>
        <Button
          label="Übungen"
          variant="secondary"
          onPress={() => {
            router.push('/admin/uebungen');
          }}
        />
      </Row>
      <Body muted>
        Abgeschaltete Funktionen verschwinden für alle aus der App. Wer schon Daten eingetragen hat,
        kann sie weiter ansehen und löschen.
      </Body>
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
      {list === null ? (
        error === '' && <Loading />
      ) : (
        <CardList>
          {list.map((flag) => (
            <View key={flag.key} style={styles.row}>
              <View style={styles.text}>
                <Text style={styles.name}>
                  {FEATURE_LABELS[flag.key]}: {flag.enabled ? 'an' : 'aus'}
                </Text>
                <Text style={styles.meta}>{flag.description}</Text>
              </View>
              <Button
                label={flag.enabled ? 'Ausschalten' : 'Einschalten'}
                variant="secondary"
                busy={busy === flag.key}
                onPress={() => {
                  toggle(flag);
                }}
              />
            </View>
          ))}
        </CardList>
      )}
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
  text: { flexGrow: 1, flexBasis: 200, gap: space[1] },
  name: { ...type.bodyStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
