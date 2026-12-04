import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { appUrl, currentLocation } from '../account/forms.ts';
import { api, ApiError, errorText } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { usesToken } from '../lib/token.ts';
import { Body, Button, ErrorText, Field, Heading, Screen, TextLink } from '../ui/components.tsx';

interface SignInResponse {
  twoFactorRedirect?: boolean;
}

export default function SignIn() {
  const { refresh } = useSession();
  const [unverified, setUnverified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setUnverified(false);
    action()
      .catch((caught: unknown) => {
        setError(errorText(caught));
        setUnverified(caught instanceof ApiError && caught.code === 'EMAIL_NOT_VERIFIED');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const done = async () => {
    const me = await refresh();
    const roles = me?.roles ?? [];
    // Im Browser direkt in den Arbeitsbereich. In der App trainiert auch der Trainer selbst.
    if (Platform.OS === 'web' && roles.includes('trainer')) router.replace('/trainer');
    else router.replace(roles.includes('admin') ? '/admin/uebungen' : '/');
  };

  const signIn = () => {
    run(async () => {
      const result = await api<SignInResponse>('POST', '/api/auth/sign-in/email', {
        email: email.trim(),
        password,
        // Ziel des neuen Bestätigungslinks, falls die Adresse noch nicht bestätigt ist.
        callbackURL: appUrl('/e-mail-bestaetigt', currentLocation()),
      });
      if (result.twoFactorRedirect === true) {
        // Der Zwischenschritt hängt an einem Cookie, das iOS und Android hier nicht mitschicken.
        if (usesToken) {
          throw new ApiError(
            0,
            'Konten mit Zwei-Faktor-Anmeldung melden sich vorerst im Browser an: goldsteinpt.de/app',
          );
        }
        setNeedsCode(true);
      } else await done();
    });
  };

  const verify = () => {
    run(async () => {
      await api('POST', '/api/auth/two-factor/verify-totp', { code: code.trim() });
      await done();
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Anmelden' }} />
      <Heading>Anmelden</Heading>
      {needsCode ? (
        <>
          <Body muted>Gib den sechsstelligen Code aus deiner Authenticator-App ein.</Body>
          <Field
            label="Code"
            value={code}
            onChangeText={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onSubmitEditing={verify}
            autoFocus
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Bestätigen" onPress={verify} busy={busy} />
        </>
      ) : (
        <>
          <Field
            label="E-Mail"
            value={email}
            onChangeText={setEmail}
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
          />
          <Field
            label="Passwort"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            onSubmitEditing={signIn}
          />
          <ErrorText>{error}</ErrorText>
          {unverified && (
            <Body muted>Wir haben dir gerade einen neuen Bestätigungslink geschickt.</Body>
          )}
          <Button label="Anmelden" onPress={signIn} busy={busy} />
          <TextLink href="/passwort-vergessen">Passwort vergessen?</TextLink>
          <TextLink href="/registrieren">Neu hier? Konto anlegen</TextLink>
        </>
      )}
    </Screen>
  );
}
