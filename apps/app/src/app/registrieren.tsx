import { Stack } from 'expo-router';
import { useState } from 'react';
import { appUrl, currentLocation, emailProblem, passwordProblem } from '../account/forms.ts';
import { api, errorText } from '../lib/api.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { Body, Button, ErrorText, Field, Heading, Screen, TextLink } from '../ui/components.tsx';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = () => {
    const problem =
      (name.trim() === '' ? 'Bitte gib deinen Namen ein.' : null) ??
      emailProblem(email) ??
      passwordProblem(password, repeat);
    if (problem !== null) {
      setError(problem);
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
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Registrieren' }} />
      <Heading>Registrieren</Heading>
      {sent ? (
        <>
          {/* Gleiche Antwort für neue und bekannte Adressen, damit niemand Konten erraten kann. */}
          <Body>
            Fast geschafft. Wir haben dir eine Mail an {email.trim()} geschickt. Bestätige darin
            deine Adresse, danach kannst du dich anmelden. Der Link gilt eine Stunde.
          </Body>
          <TextLink href="/anmelden">Zur Anmeldung</TextLink>
        </>
      ) : (
        <>
          <Field label="Name" value={name} onChangeText={setName} autoComplete="name" />
          <Field
            label="E-Mail"
            value={email}
            onChangeText={setEmail}
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
          />
          <Field
            label="Passwort (mindestens 12 Zeichen)"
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
          <Body muted>Ein langer Satz ist sicherer als ein kurzes Wort mit Sonderzeichen.</Body>
          <Body muted>
            Mit der Registrierung bestätigst du, dass du mindestens 16 Jahre alt bist, und
            akzeptierst die Nutzungsbedingungen. Wie wir mit deinen Daten umgehen, steht in der
            Datenschutzerklärung.
          </Body>
          <TextLink href={LEGAL_URLS.nutzungsbedingungen}>Nutzungsbedingungen lesen</TextLink>
          <TextLink href={LEGAL_URLS.datenschutz}>Datenschutzerklärung lesen</TextLink>
          <ErrorText>{error}</ErrorText>
          <Button label="Konto anlegen" onPress={submit} busy={busy} />
          <TextLink href="/anmelden">Ich habe schon ein Konto</TextLink>
        </>
      )}
    </Screen>
  );
}
