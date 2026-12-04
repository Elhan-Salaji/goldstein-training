import { Stack } from 'expo-router';
import { useState } from 'react';
import { appUrl, currentLocation, emailProblem } from '../account/forms.ts';
import { api, errorText } from '../lib/api.ts';
import { Body, Button, ErrorText, Field, Heading, Screen, TextLink } from '../ui/components.tsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = () => {
    const problem = emailProblem(email);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    api('POST', '/api/auth/request-password-reset', {
      email: email.trim(),
      redirectTo: appUrl('/passwort-neu', currentLocation()),
    })
      .then(() => {
        setSent(true);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Passwort vergessen' }} />
      <Heading>Passwort vergessen</Heading>
      {sent ? (
        <>
          <Body>
            Wenn es zu {email.trim()} ein Konto gibt, bekommst du gleich eine Mail mit einem Link.
            Er gilt eine Stunde.
          </Body>
          <TextLink href="/anmelden">Zur Anmeldung</TextLink>
        </>
      ) : (
        <>
          <Body muted>
            Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link für ein neues Passwort.
          </Body>
          <Field
            label="E-Mail"
            value={email}
            onChangeText={setEmail}
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            onSubmitEditing={submit}
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Link schicken" onPress={submit} busy={busy} />
          <TextLink href="/anmelden">Zurück zur Anmeldung</TextLink>
        </>
      )}
    </Screen>
  );
}
