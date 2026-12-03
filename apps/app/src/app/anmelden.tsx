import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { api, errorText } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Body, Button, ErrorText, Field, Heading, Screen } from '../ui/components.tsx';

interface SignInResponse {
  twoFactorRedirect?: boolean;
}

export default function SignIn() {
  const { refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  const done = async () => {
    await refresh();
    router.replace('/admin/uebungen');
  };

  const signIn = () => {
    run(async () => {
      const result = await api<SignInResponse>('POST', '/api/auth/sign-in/email', {
        email: email.trim(),
        password,
      });
      if (result.twoFactorRedirect === true) setNeedsCode(true);
      else await done();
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
          <Button label="Anmelden" onPress={signIn} busy={busy} />
        </>
      )}
    </Screen>
  );
}
