import { type Href, Link, router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { appUrl, currentLocation, fieldOfProblem, type FormField } from '../account/forms.ts';
import { api, ApiError, errorText } from '../lib/api.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { useSession } from '../lib/session.tsx';
import { usesToken } from '../lib/token.ts';
import { Card } from '../ui/Card.tsx';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Body, Button, Field, TextLink } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { color, size, space, type } from '../ui/theme.ts';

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
  const reveal = useReveal();

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setUnverified(false);
    action()
      .catch((caught: unknown) => {
        setError(errorText(caught));
        reveal.request();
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

  const errorFor = (field: FormField) => (fieldOfProblem(error) === field ? error : undefined);
  const formError = fieldOfProblem(error) === null ? error : '';

  return (
    <AuthScreen title="Anmelden" reveal={reveal}>
      <Stack.Screen options={{ title: 'Anmelden' }} />
      {needsCode ? (
        <Card style={styles.form}>
          <Body muted>Gib den sechsstelligen Code aus deiner Authenticator-App ein.</Body>
          <Field
            label="Code"
            required
            value={code}
            onChangeText={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onSubmitEditing={verify}
            autoFocus
            error={errorFor('code')}
          />
          <LoadError message={formError} />
          <Button label="Bestätigen" stretch onPress={verify} busy={busy} />
        </Card>
      ) : (
        <>
          <Card style={styles.form}>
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
              label="Passwort"
              required
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
              onSubmitEditing={signIn}
              error={errorFor('password')}
            />
            <LoadError message={formError} />
            {unverified && (
              <Body muted>Wir haben dir gerade einen neuen Bestätigungslink geschickt.</Body>
            )}
            <Button label="Anmelden" stretch onPress={signIn} busy={busy} />
          </Card>
          <TextLink href="/passwort-vergessen">Passwort vergessen?</TextLink>
          <TextLink href="/registrieren">Neu hier? Konto anlegen</TextLink>
          <View style={styles.legal}>
            <LegalLink href={LEGAL_URLS.datenschutz}>Datenschutzerklärung</LegalLink>
            <LegalLink href={LEGAL_URLS.nutzungsbedingungen}>Nutzungsbedingungen</LegalLink>
          </View>
        </>
      )}
    </AuthScreen>
  );
}

/** Rechtstexte leiser als die Wege zum Konto, aber weiter mit voller Trefferfläche. */
function LegalLink({ href, children }: { href: Href; children: string }) {
  return (
    <Link href={href} asChild>
      <Pressable style={styles.legalTarget}>
        <Text style={styles.legalText}>{children}</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  legal: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: space[4],
  },
  legalTarget: { minHeight: size.target, justifyContent: 'center' },
  legalText: { ...type.caption, color: color.textSecondary, textDecorationLine: 'underline' },
});
