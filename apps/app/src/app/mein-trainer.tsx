/**
 * Kundensicht (#95): Trainer per E-Mail anfragen und dabei die Daten
 * freigeben, Status sehen, Anfrage zurückziehen oder Verbindung beenden.
 * Beenden widerruft die Freigabe. Geht nur mit Netz.
 */
import { TRAINER_SHARING_CONSENT, type TrainerLink } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { emailProblem } from '../account/forms.ts';
import { ApiError, errorText, type FieldError, network } from '../lib/api.ts';
import { berlinDay, formatLongDay } from '../lib/format.ts';
import { type ClientLink, currentTrainer } from '../trainer/links.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Field,
  Heading,
  Label,
  Loading,
  Screen,
} from '../ui/components.tsx';

const day = (at: string) => formatLongDay(berlinDay(new Date(at)));

export default function MyTrainerScreen() {
  const [current, setCurrent] = useState<ClientLink | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);

  const fail = (caught: unknown) => {
    setError(errorText(caught));
    setOffline(caught instanceof ApiError && caught.status === 0);
    if (caught instanceof ApiError) setFields(caught.fields);
  };

  const load = useCallback(async () => {
    const links = await network<TrainerLink[]>('GET', '/trainer-links');
    setCurrent(currentTrainer(links) ?? null);
  }, []);

  useEffect(() => {
    load().catch(fail);
  }, [load]);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setOffline(false);
    setFields([]);
    action()
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
  };

  const request = () => {
    const problem = emailProblem(email);
    if (problem !== null) {
      setFields([{ field: 'trainerEmail', message: problem }]);
      return;
    }
    run(async () => {
      await network('POST', '/trainer-links', {
        trainerEmail: email.trim(),
        consentVersion: TRAINER_SHARING_CONSENT.version,
      });
      setEmail('');
      await load();
    });
  };

  const end = (link: ClientLink) => {
    run(async () => {
      await network('POST', `/trainer-links/${link.id}/end`);
      setConfirmEnd(false);
      await load();
    });
  };

  const offlineHint = offline && (
    <Body muted>Trainer anfragen und Verbindungen ändern geht nur mit Internetverbindung.</Body>
  );

  if (current === undefined) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Mein Trainer' }} />
        {error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}
        {offlineHint}
      </Screen>
    );
  }

  if (current === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Mein Trainer' }} />
        <Heading>Trainer anfragen</Heading>
        <Body muted>
          Gib die E-Mail-Adresse deines Trainers ein. Die Anfrage erscheint im Trainer-Bereich und
          kann dort angenommen werden.
        </Body>
        <Field
          label="E-Mail des Trainers"
          value={email}
          onChangeText={setEmail}
          inputMode="email"
          autoCapitalize="none"
          autoComplete="email"
          error={fields.find((field) => field.field === 'trainerEmail')?.message}
        />
        <View style={styles.consent}>
          <Label>Freigabe</Label>
          <Body>{TRAINER_SHARING_CONSENT.text}</Body>
        </View>
        <ErrorText>{error}</ErrorText>
        {offlineHint}
        <Button label="Anfragen und Daten freigeben" stretch busy={busy} onPress={request} />
      </Screen>
    );
  }

  const active = current.status === 'active';
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Mein Trainer' }} />
      <View style={{ gap: 4 }}>
        <Label accent>{active ? 'Verbunden' : 'Angefragt'}</Label>
        <Heading>{current.partner.name}</Heading>
        <Body muted>{current.partner.email}</Body>
      </View>
      <Text style={styles.status}>
        {active
          ? `Seit ${day(current.decidedAt ?? current.requestedAt)} siehst du hier Routinen und Feedback deines Trainers.`
          : `Angefragt am ${day(current.requestedAt)}. Sobald die Anfrage angenommen ist, sieht dein Trainer deine Daten.`}
      </Text>
      <View style={styles.consent}>
        <Label>Deine Freigabe</Label>
        <Body>{TRAINER_SHARING_CONSENT.text}</Body>
      </View>
      <ErrorText>{error}</ErrorText>
      {offlineHint}
      {confirmEnd ? (
        <View style={styles.confirm}>
          <Body>
            {active
              ? 'Damit widerrufst du die Freigabe. Dein Trainer sieht danach nichts mehr von dir. Zugewiesene Routinen bleiben bei dir.'
              : 'Die Anfrage wird zurückgezogen und die Freigabe widerrufen.'}
          </Body>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label={active ? 'Beenden' : 'Zurückziehen'}
              variant="danger"
              busy={busy}
              onPress={() => {
                end(current);
              }}
            />
            <Button
              label="Abbrechen"
              variant="secondary"
              onPress={() => {
                setConfirmEnd(false);
              }}
            />
          </View>
        </View>
      ) : (
        <Button
          label={active ? 'Verbindung beenden …' : 'Anfrage zurückziehen …'}
          variant="danger"
          onPress={() => {
            setConfirmEnd(true);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  consent: { gap: 6, padding: 14, borderWidth: 1, borderColor: colors.border },
  status: { color: colors.text, fontSize: 15, lineHeight: 22 },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
});
