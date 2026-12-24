import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  appUrl,
  currentLocation,
  emailProblem,
  fieldOfProblem,
  type FormField,
  passwordProblem,
} from '../account/forms.ts';
import { api, errorText } from '../lib/api.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { Card } from '../ui/Card.tsx';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Body, Button, Field, TextLink } from '../ui/components.tsx';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const reveal = useReveal();

  const submit = () => {
    const problem =
      (name.trim() === '' ? 'Bitte gib deinen Namen ein.' : null) ??
      emailProblem(email) ??
      passwordProblem(password, repeat);
    if (problem !== null) {
      setError(problem);
      reveal.request();
      return;
    }
    setBusy(true);
    setError('');
    api('POST', '/api/auth/sign-up/email', {
      name: name.trim(),
      email: email.trim(),
      password,
      callbackURL: appUrl('/e-mail-bestaetigt', currentLocation()),
    })
      .then(() => {
        setSent(true);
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

  return (
    <AuthScreen title="Registrieren" reveal={reveal}>
      <Stack.Screen options={{ title: 'Registrieren' }} />
      {sent ? (
        <>
          {/* Gleiche Antwort für neue und bekannte Adressen, damit niemand Konten erraten kann. */}
          <Notice kind="success">
            {`Fast geschafft. Wir haben dir eine Mail an ${email.trim()} geschickt. Bestätige darin deine Adresse, danach kannst du dich anmelden. Der Link gilt eine Stunde.`}
          </Notice>
          <TextLink href="/anmelden">Zur Anmeldung</TextLink>
        </>
      ) : (
        <>
          <Card style={styles.form}>
            <Field
              label="Name"
              required
              value={name}
              onChangeText={setName}
              autoComplete="name"
              error={errorFor('name')}
            />
            <Field
              label="E-Mail"
              required
              value={email}
              onChangeText={setEmail}
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              error={errorFor('email')}
            />
            <Field
              label="Passwort (mindestens 12 Zeichen)"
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
            <Body muted>Ein langer Satz ist sicherer als ein kurzes Wort mit Sonderzeichen.</Body>
            <Body muted>
              Mit der Registrierung bestätigst du, dass du mindestens 16 Jahre alt bist, und
              akzeptierst die Nutzungsbedingungen. Wie wir mit deinen Daten umgehen, steht in der
              Datenschutzerklärung.
            </Body>
            <TextLink href={LEGAL_URLS.nutzungsbedingungen}>Nutzungsbedingungen lesen</TextLink>
            <TextLink href={LEGAL_URLS.datenschutz}>Datenschutzerklärung lesen</TextLink>
            <LoadError message={formError} />
            <Button label="Konto anlegen" stretch onPress={submit} busy={busy} />
          </Card>
          <TextLink href="/anmelden">Ich habe schon ein Konto</TextLink>
        </>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
