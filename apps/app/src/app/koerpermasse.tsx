import {
  BODY_METRIC_LIMITS,
  BODY_METRICS,
  type BodyMeasurement,
  type BodyMetric,
  type Consent,
  HEALTH_DATA_CONSENT,
} from '@gt/contracts';
import { Redirect, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatDate, formatValue, parseDecimal, valueProblem } from '../body/format.ts';
import { api, errorText } from '../lib/api.ts';
import { hasFeature } from '../lib/features.ts';
import { useSession } from '../lib/session.tsx';
import {
  Body,
  Button,
  Chip,
  colors,
  ErrorText,
  Field,
  Heading,
  Loading,
  Screen,
} from '../ui/components.tsx';

/**
 * Körpermaße (Gesundheitsdaten, Art. 9 DSGVO). Ohne Einwilligung zeigt der
 * Screen nur den Einwilligungstext. Widerruf löscht alle Werte.
 * Ist die Funktion abgeschaltet (#110), gibt es keine neue Einwilligung und
 * keine neuen Werte. Vorhandene Werte lassen sich weiter ansehen und löschen.
 */
export default function BodyMeasurements() {
  const { me } = useSession();
  const [consented, setConsented] = useState<boolean | undefined>(undefined);
  const [values, setValues] = useState<BodyMeasurement[]>([]);
  const [metric, setMetric] = useState<BodyMetric>('body_weight_kg');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const load = useCallback(async () => {
    const consents = await api<Consent[]>('GET', '/consents');
    const has = consents.some((entry) => entry.purpose === 'health_data');
    setConsented(has);
    setValues(has ? await api<BodyMeasurement[]>('GET', '/body-measurements') : []);
  }, []);

  useEffect(() => {
    if (me === null || me === undefined) return;
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [me, load]);

  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;
  if (consented === undefined) return error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>;

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    action()
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const enabled = hasFeature(me, 'koerpermasse');

  if (!consented && !enabled) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Körpermaße' }} />
        <Heading>Körpermaße</Heading>
        <Body muted>Körpermaße sind gerade nicht verfügbar.</Body>
      </Screen>
    );
  }

  if (!consented) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Körpermaße' }} />
        <Heading>Körpermaße</Heading>
        <Body>{HEALTH_DATA_CONSENT.text}</Body>
        <ErrorText>{error}</ErrorText>
        <Button
          label="Ich willige ein"
          busy={busy}
          onPress={() => {
            run(async () => {
              await api('POST', '/consents', {
                purpose: 'health_data',
                version: HEALTH_DATA_CONSENT.version,
              });
              await load();
            });
          }}
        />
        <Body muted>Ohne Einwilligung funktioniert alles andere wie gewohnt.</Body>
      </Screen>
    );
  }

  const save = () => {
    const problem = valueProblem(metric, input);
    if (problem !== null) {
      setError(problem);
      return;
    }
    run(async () => {
      await api('POST', '/body-measurements', {
        metricKey: metric,
        value: parseDecimal(input),
        measuredAt: new Date().toISOString(),
      });
      setInput('');
      await load();
    });
  };

  const shown = values.filter((entry) => entry.metricKey === metric);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Körpermaße' }} />
      <Heading>Körpermaße</Heading>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BODY_METRICS.map((key) => (
          <Chip
            key={key}
            label={BODY_METRIC_LIMITS[key].label}
            selected={metric === key}
            onPress={() => {
              setMetric(key);
              setError('');
            }}
          />
        ))}
      </View>
      {enabled ? (
        <>
          <Field
            label={`${BODY_METRIC_LIMITS[metric].label} heute`}
            value={input}
            onChangeText={setInput}
            inputMode="decimal"
            onSubmitEditing={save}
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Speichern" onPress={save} busy={busy} />
        </>
      ) : (
        <>
          <Body muted>
            Neue Werte sind gerade nicht möglich. Deine bisherigen Werte kannst du ansehen und
            löschen.
          </Body>
          <ErrorText>{error}</ErrorText>
        </>
      )}

      {shown.length === 0 ? (
        <Body muted>Noch keine Werte.</Body>
      ) : (
        shown.map((entry) => (
          <View
            key={entry.id}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottomWidth: 1,
              borderBottomColor: colors.surface,
              paddingVertical: 10,
            }}
          >
            <Text style={{ color: colors.text, fontSize: 15 }}>
              {formatDate(entry.measuredAt)}: {formatValue(entry.value)}
            </Text>
            <Pressable
              role="button"
              aria-label={`Wert vom ${formatDate(entry.measuredAt)} löschen`}
              onPress={() => {
                run(async () => {
                  await api('DELETE', `/body-measurements/${entry.id}`);
                  await load();
                });
              }}
              style={{ padding: 8 }}
            >
              <Text style={{ color: colors.muted }}>Löschen</Text>
            </Pressable>
          </View>
        ))
      )}

      <Heading>Einwilligung</Heading>
      {confirmRevoke ? (
        <>
          <Body>
            Beim Widerruf werden alle {values.length} gespeicherten Werte sofort gelöscht.
          </Body>
          <Button
            label="Widerrufen und alles löschen"
            variant="danger"
            busy={busy}
            onPress={() => {
              run(async () => {
                await api('DELETE', '/consents/health_data');
                setConfirmRevoke(false);
                await load();
              });
            }}
          />
          <Button
            label="Abbrechen"
            variant="secondary"
            onPress={() => {
              setConfirmRevoke(false);
            }}
          />
        </>
      ) : (
        <Button
          label="Einwilligung widerrufen …"
          variant="danger"
          onPress={() => {
            setConfirmRevoke(true);
          }}
        />
      )}
    </Screen>
  );
}
