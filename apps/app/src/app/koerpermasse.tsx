import {
  BODY_METRIC_LIMITS,
  BODY_METRICS,
  type BodyMeasurement,
  type BodyMetric,
  type Consent,
  HEALTH_DATA_CONSENT,
} from '@gt/contracts';
import { moveFocus, useReturnFocus } from '../ui/a11y.ts';
import { NO_HEADER_TITLE } from '../ui/header-title.tsx';
import { Redirect, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInstance, type ViewInstance } from 'react-native';
import {
  formatDate,
  formatValue,
  isValueProblem,
  parseDecimal,
  valueProblem,
} from '../body/format.ts';
import { api, errorText } from '../lib/api.ts';
import { hasFeature } from '../lib/features.ts';
import { useSession } from '../lib/session.tsx';
import { Card, CardList } from '../ui/Card.tsx';
import { Body, Button, Chip, Field, Heading, Loading, Screen, Section } from '../ui/components.tsx';
import { ConfirmPanel, EmptyState, LoadError } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { color, size, space, type } from '../ui/theme.ts';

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
  const trigger = useReturnFocus(confirmRevoke);
  const [removing, setRemoving] = useState<BodyMeasurement | null>(null);
  const [asked, setAsked] = useState('');
  // Nach dem letzten Wert geht der Fokus auf „Speichern“, sobald der Button wieder bedienbar ist.
  const saveButton = useRef<ViewInstance>(null);
  // Ist die Funktion aus, gibt es „Speichern“ nicht: dann die Überschrift.
  const heading = useRef<TextInstance>(null);
  const [focusSave, setFocusSave] = useState(false);
  useEffect(() => {
    if (!focusSave || busy) return;
    moveFocus(saveButton.current ?? heading.current);
    setFocusSave(false);
  }, [focusSave, busy]);
  // Jedes Antippen baut die Rückfrage neu auf: Sie holt sich Fokus und Bild auch dann,
  // wenn schon eine für eine andere Zeile offen ist.
  const [round, setRound] = useState(0);
  const removeTrigger = useReturnFocus(removing !== null);
  const reveal = useReveal();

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
  if (consented === undefined) {
    return error === '' ? (
      <Loading />
    ) : (
      <Screen>
        <LoadError
          message={error}
          onRetry={() => {
            setError('');
            load().catch((caught: unknown) => {
              setError(errorText(caught));
            });
          }}
        />
      </Screen>
    );
  }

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
        <Stack.Screen options={{ title: 'Körpermaße', ...NO_HEADER_TITLE }} />
        <Heading>Körpermaße</Heading>
        <EmptyState icon="profile">Körpermaße sind gerade nicht verfügbar.</EmptyState>
      </Screen>
    );
  }

  if (!consented) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Körpermaße', ...NO_HEADER_TITLE }} />
        <Heading>Körpermaße</Heading>
        <Card style={styles.form}>
          <Body>{HEALTH_DATA_CONSENT.text}</Body>
          <LoadError message={error} />
          <Button
            label="Ich willige ein"
            stretch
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
        </Card>
        <Body muted>Ohne Einwilligung funktioniert alles andere wie gewohnt.</Body>
      </Screen>
    );
  }

  const save = () => {
    const problem = valueProblem(metric, input);
    if (problem !== null) {
      setError(problem);
      reveal.request();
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
    <Screen reveal={reveal}>
      <Stack.Screen options={{ title: 'Körpermaße', ...NO_HEADER_TITLE }} />
      <Heading ref={heading}>Körpermaße</Heading>
      <View role="radiogroup" aria-label="Messwert" style={styles.chips}>
        {BODY_METRICS.map((key) => (
          <Chip
            key={key}
            single
            label={BODY_METRIC_LIMITS[key].label}
            selected={metric === key}
            onPress={() => {
              setMetric(key);
              setError('');
              setRemoving(null);
            }}
          />
        ))}
      </View>
      {enabled ? (
        <Card style={styles.form}>
          <Field
            label={`${BODY_METRIC_LIMITS[metric].label} heute`}
            required
            value={input}
            onChangeText={setInput}
            inputMode="decimal"
            onSubmitEditing={save}
            // Die Prüfung der Zahl gehört ans Feld, alles andere darunter.
            error={isValueProblem(error) ? error : undefined}
          />
          <LoadError message={isValueProblem(error) ? '' : error} />
          <Button ref={saveButton} label="Speichern" stretch onPress={save} busy={busy} />
        </Card>
      ) : (
        <>
          <Body muted>
            Neue Werte sind gerade nicht möglich. Deine bisherigen Werte kannst du ansehen und
            löschen.
          </Body>
          <LoadError message={error} />
        </>
      )}

      {removing !== null && (
        <ConfirmPanel
          key={round}
          text={`Wert ${formatValue(removing.value)} vom ${formatDate(removing.measuredAt)} löschen?`}
          confirmLabel="Löschen"
          cancelLabel="Behalten"
          onConfirm={() => {
            const { id } = removing;
            // Die Zeile verschwindet: Fokus auf die nächste, sonst auf „Speichern“.
            const index = shown.findIndex((entry) => entry.id === id);
            const neighbour = shown[index + 1] ?? shown[index - 1];
            if (neighbour === undefined) setFocusSave(true);
            else setAsked(neighbour.id);
            setRemoving(null);
            run(async () => {
              await api('DELETE', `/body-measurements/${id}`);
              await load();
            });
          }}
          onCancel={() => {
            setRemoving(null);
          }}
        />
      )}
      {shown.length === 0 ? (
        <EmptyState icon="history">Noch keine Werte.</EmptyState>
      ) : (
        <CardList>
          {shown.map((entry) => (
            <View key={entry.id} style={styles.value}>
              <Text style={styles.valueText}>
                {formatDate(entry.measuredAt)}: {formatValue(entry.value)}
              </Text>
              {/* Eigene Hülle: So steht der Button mittig zum Wert. */}
              <View>
                <Button
                  {...(entry.id === asked ? { ref: removeTrigger } : {})}
                  label="Löschen"
                  variant="danger"
                  accessibilityLabel={`Wert ${formatValue(entry.value)} vom ${formatDate(entry.measuredAt)} löschen`}
                  onPress={() => {
                    setAsked(entry.id);
                    setRemoving(entry);
                    setRound((current) => current + 1);
                  }}
                />
              </View>
            </View>
          ))}
        </CardList>
      )}

      <Section title="Einwilligung">
        {confirmRevoke ? (
          <ConfirmPanel
            text={`Beim Widerruf werden alle ${String(values.length)} gespeicherten Werte sofort gelöscht.`}
            confirmLabel="Widerrufen und alles löschen"
            cancelLabel="Abbrechen"
            busy={busy}
            onConfirm={() => {
              run(async () => {
                await api('DELETE', '/consents/health_data');
                setConfirmRevoke(false);
                await load();
              });
            }}
            onCancel={() => {
              setConfirmRevoke(false);
            }}
          />
        ) : (
          <Button
            ref={trigger}
            label="Einwilligung widerrufen …"
            variant="danger"
            onPress={() => {
              setConfirmRevoke(true);
            }}
          />
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  value: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: space[4],
  },
  valueText: { ...type.data, color: color.textPrimary, flex: 1 },
});
