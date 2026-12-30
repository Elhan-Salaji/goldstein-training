import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { appUrl, currentLocation, emailProblem, fieldOfProblem } from '../account/forms.ts';
import { MailLimitHint } from '../account/MailLimitHint.tsx';
import { api, errorText } from '../lib/api.ts';
import { Card } from '../ui/Card.tsx';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Body, Button, Field, TextLink } from '../ui/components.tsx';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const reveal = useReveal();

  const submit = () => {
    const problem = emailProblem(email);
    if (problem !== null) {
      setError(problem);
      reveal.request();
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

  const emailError = fieldOfProblem(error) === 'email' ? error : undefined;

  return (
    <AuthScreen title="Passwort vergessen" reveal={reveal}>
      <Stack.Screen options={{ title: 'Passwort vergessen' }} />
      {sent ? (
        <>
          <Notice kind="success">
            {`Wenn es zu ${email.trim()} ein Konto gibt, bekommst du gleich eine Mail mit einem Link. Er gilt eine Stunde.`}
          </Notice>
          <MailLimitHint />
          <TextLink href="/anmelden">Zur Anmeldung</TextLink>
        </>
      ) : (
        <>
          <Card style={styles.form}>
            <Body muted>
              Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link für ein neues Passwort.
            </Body>
            <Field
              label="E-Mail"
              required
              value={email}
              onChangeText={setEmail}
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              onSubmitEditing={submit}
              error={emailError}
            />
            <LoadError message={emailError === undefined ? error : ''} />
            <Button label="Link schicken" stretch onPress={submit} busy={busy} />
          </Card>
          <TextLink href="/anmelden">Zurück zur Anmeldung</TextLink>
        </>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
