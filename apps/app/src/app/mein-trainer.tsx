/**
 * Kundensicht (#95): Trainer per E-Mail anfragen und dabei die Daten
 * freigeben, Status sehen, Anfrage zurückziehen oder Verbindung beenden.
 * Beenden widerruft die Freigabe. Geht nur mit Netz.
 */
import { useReturnFocus } from '../ui/a11y.ts';
import { PLAIN_HEADER_TITLE } from '../ui/header-title.tsx';
import { TRAINER_SHARING_CONSENT, type TrainerLink } from '@gt/contracts';
import { Link, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { emailProblem } from '../account/forms.ts';
import { ApiError, errorText, type FieldError, network } from '../lib/api.ts';
import { berlinDay, formatLongDay } from '../lib/format.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { type ClientLink, currentTrainer } from '../trainer/links.ts';
import { Card, Divider } from '../ui/Card.tsx';
import { Body, Button, Field, Heading, Label, Loading, Screen } from '../ui/components.tsx';
import { ConfirmPanel, LoadError, Notice } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { color } from '../ui/theme.ts';

const day = (at: string) => formatLongDay(berlinDay(new Date(at)));

export default function MyTrainerScreen() {
  const [current, setCurrent] = useState<ClientLink | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const trigger = useReturnFocus(confirmEnd);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const reveal = useReveal();

  const fail = (caught: unknown) => {
    setError(errorText(caught));
    setOffline(caught instanceof ApiError && caught.status === 0);
    if (caught instanceof ApiError) setFields(caught.fields);
    reveal.request();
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
      reveal.request();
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

  // Ohne Netz steht der Hinweis, was nicht geht, direkt bei der Meldung.
  const problem = offline ? (
    <Notice kind="offline">
      {`${error} Trainer anfragen und Verbindungen ändern geht nur mit Internetverbindung.`}
    </Notice>
  ) : (
    <LoadError message={error} />
  );

  if (current === undefined) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Mein Trainer' }} />
        {error === '' ? <Loading /> : problem}
      </Screen>
    );
  }

  if (current === null) {
    return (
      <Screen reveal={reveal}>
        <Stack.Screen options={{ title: 'Mein Trainer', ...PLAIN_HEADER_TITLE }} />
        <Heading>Trainer anfragen</Heading>
        <Body muted>
          Gib die E-Mail-Adresse deines Trainers ein. Die Anfrage erscheint im Trainer-Bereich und
          kann dort angenommen werden.
        </Body>
        <Field
          label="E-Mail des Trainers"
          required
          value={email}
          onChangeText={setEmail}
          inputMode="email"
          autoCapitalize="none"
          autoComplete="email"
          error={fields.find((field) => field.field === 'trainerEmail')?.message}
        />
        <Card>
          <Label>Freigabe</Label>
          <Body>{TRAINER_SHARING_CONSENT.text}</Body>
        </Card>
        <Body muted>
          Schon ab der Anfrage seht ihr gegenseitig Name und E-Mail-Adresse. Mehr dazu in der{' '}
          <Link href={LEGAL_URLS.datenschutz} style={styles.link}>
            Datenschutzerklärung
          </Link>
          .
        </Body>
        {problem}
        <Button label="Anfragen und Daten freigeben" stretch busy={busy} onPress={request} />
      </Screen>
    );
  }

  const active = current.status === 'active';
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Mein Trainer', ...PLAIN_HEADER_TITLE }} />
      <Card>
        <Label>{active ? 'Verbunden' : 'Angefragt'}</Label>
        <Heading>{current.partner.name}</Heading>
        <Body muted>{current.partner.email}</Body>
        <Divider />
        <Body>
          {active
            ? `Seit ${day(current.decidedAt ?? current.requestedAt)} siehst du hier Routinen und Feedback deines Trainers.`
            : `Angefragt am ${day(current.requestedAt)}. Sobald die Anfrage angenommen ist, sieht dein Trainer deine Trainingsdaten.`}
        </Body>
      </Card>
      <Card>
        <Label>Deine Freigabe</Label>
        <Body>{TRAINER_SHARING_CONSENT.text}</Body>
      </Card>
      {problem}
      {confirmEnd ? (
        <ConfirmPanel
          text={
            active
              ? 'Damit widerrufst du die Freigabe. Dein Trainer sieht danach nichts mehr von dir. Zugewiesene Routinen bleiben bei dir.'
              : 'Die Anfrage wird zurückgezogen und die Freigabe widerrufen.'
          }
          confirmLabel={active ? 'Beenden' : 'Zurückziehen'}
          cancelLabel="Abbrechen"
          busy={busy}
          onConfirm={() => {
            end(current);
          }}
          onCancel={() => {
            setConfirmEnd(false);
          }}
        />
      ) : (
        <Button
          ref={trigger}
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
  link: { color: color.accent, textDecorationLine: 'underline' },
});
