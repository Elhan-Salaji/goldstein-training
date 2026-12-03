import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { passwordProblem } from '../account/forms.ts';
import { api, errorText } from '../lib/api.ts';
import { Body, Button, ErrorText, Field, Heading, Screen, TextLink } from '../ui/components.tsx';

/** Ziel des Links aus der Mail: Better Auth hängt ?token=… oder ?error=INVALID_TOKEN an. */
export default function NewPassword() {
  const { token, error: linkError } = useLocalSearchParams<{ token?: string; error?: string }>();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const usable = token !== undefined && token !== '' && (linkError ?? '') === '';

  const submit = () => {
    const problem = passwordProblem(password, repeat);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    api('POST', '/api/auth/reset-password', { newPassword: password, token })
      .then(() => {
        setDone(true);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  let content;
  if (done) {
    content = (
      <>
        <Body>Dein Passwort ist geändert. Aus Sicherheitsgründen bist du überall abgemeldet.</Body>
        <TextLink href="/anmelden">Jetzt anmelden</TextLink>
      </>
    );
  } else if (!usable) {
    content = (
      <>
        <Body>Der Link ist ungültig oder abgelaufen.</Body>
        <TextLink href="/passwort-vergessen">Neuen Link anfordern</TextLink>
      </>
    );
  } else {
    content = (
      <>
        <Field
          label="Neues Passwort (mindestens 12 Zeichen)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
        />
        <Field
          label="Passwort wiederholen"
          value={repeat}
          onChangeText={setRepeat}
          secureTextEntry
          autoComplete="new-password"
          onSubmitEditing={submit}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Passwort speichern" onPress={submit} busy={busy} />
      </>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Neues Passwort' }} />
      <Heading>Neues Passwort</Heading>
      {content}
    </Screen>
  );
}
