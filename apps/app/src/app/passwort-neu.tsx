import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { fieldOfProblem, type FormField, passwordProblem } from '../account/forms.ts';
import { api, errorText } from '../lib/api.ts';
import { Card } from '../ui/Card.tsx';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Button, Field, TextLink } from '../ui/components.tsx';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';

/** Ziel des Links aus der Mail: Better Auth hängt ?token=… oder ?error=INVALID_TOKEN an. */
export default function NewPassword() {
  const { token, error: linkError } = useLocalSearchParams<{ token?: string; error?: string }>();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const reveal = useReveal();

  const usable = token !== undefined && token !== '' && (linkError ?? '') === '';

  const submit = () => {
    const problem = passwordProblem(password, repeat);
    if (problem !== null) {
      setError(problem);
      reveal.request();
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
        reveal.request();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const errorFor = (field: FormField) => (fieldOfProblem(error) === field ? error : undefined);
  const formError = fieldOfProblem(error) === null ? error : '';

  let content;
  if (done) {
    content = (
      <>
        <Notice kind="success">
          Dein Passwort ist geändert. Aus Sicherheitsgründen bist du überall abgemeldet.
        </Notice>
        <TextLink href="/anmelden">Jetzt anmelden</TextLink>
      </>
    );
  } else if (!usable) {
    content = (
      <>
        <Notice kind="error">Der Link ist ungültig oder abgelaufen.</Notice>
        <TextLink href="/passwort-vergessen">Neuen Link anfordern</TextLink>
      </>
    );
  } else {
    content = (
      <Card style={styles.form}>
        <Field
          label="Neues Passwort (mindestens 12 Zeichen)"
          required
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          error={errorFor('password')}
        />
        <Field
          label="Passwort wiederholen"
          required
          value={repeat}
          onChangeText={setRepeat}
          secureTextEntry
          autoComplete="new-password"
          onSubmitEditing={submit}
          error={errorFor('repeat')}
        />
        <LoadError message={formError} />
        <Button label="Passwort speichern" stretch onPress={submit} busy={busy} />
      </Card>
    );
  }

  return (
    <AuthScreen title="Neues Passwort" reveal={reveal}>
      <Stack.Screen options={{ title: 'Neues Passwort' }} />
      {content}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
