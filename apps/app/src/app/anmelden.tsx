import { type Href, Link, router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BannedAccount } from '../account/BannedAccount.tsx';
import { TwoFactorStep } from '../account/TwoFactorStep.tsx';
import { appUrl, currentLocation, fieldOfProblem, type FormField } from '../account/forms.ts';
import { api, ApiError, errorText, forgetChallenge } from '../lib/api.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { useSession } from '../lib/session.tsx';
import { Card } from '../ui/Card.tsx';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Body, Button, Field, TextLink } from '../ui/components.tsx';
import { announce, moveFocus } from '../ui/a11y.ts';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import { color, size, space, type } from '../ui/theme.ts';

interface SignInResponse {
  twoFactorRedirect?: boolean;
}

const BACKUP_USED =
  'Dieser Ersatzcode ist jetzt verbraucht. Neue Ersatzcodes lassen sich in der App noch nicht erzeugen, bewahre die übrigen gut auf.';

/** Schrittwechsel ohne Feld: Fokus auf den Knopf, der Hinweis wird angesagt. */
const focusOnMount = (node: unknown) => {
  if (node === null) return;
  moveFocus(node);
  // iOS und Android sagt der Hinweis selbst an.
  if (Platform.OS === 'web') announce(BACKUP_USED);
};

export default function SignIn() {
  const { refresh } = useSession();
  const [unverified, setUnverified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'password' | 'code' | 'backup-used'>('password');
  // Warum es zurück zum ersten Schritt ging, etwa weil der Vorgang verfallen ist.
  const [notice, setNotice] = useState('');
  const [returned, setReturned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reveal = useReveal();
  // Die Adresse, deren Anmeldung an der Sperre scheiterte: Für sie gibt es „Konto löschen“.
  const [banned, setBanned] = useState('');
  const [deleted, setDeleted] = useState<{ localDataRemoved: boolean } | null>(null);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setUnverified(false);
    setNotice('');
    setBanned('');
    setDeleted(null);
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
      const address = email.trim();
      const result = await api<SignInResponse>('POST', '/api/auth/sign-in/email', {
        email: address,
        password,
        // Ziel des neuen Bestätigungslinks, falls die Adresse noch nicht bestätigt ist.
        callbackURL: appUrl('/e-mail-bestaetigt', currentLocation()),
      }).catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.code === 'BANNED_USER') setBanned(address);
        throw caught;
      });
      if (result.twoFactorRedirect === true) setStep('code');
      else await done();
    });
  };

  const restart = (why: string) => {
    forgetChallenge();
    setPassword('');
    setNotice(why);
    setReturned(true);
    setStep('password');
  };

  const errorFor = (field: FormField) => (fieldOfProblem(error) === field ? error : undefined);
  const formError = fieldOfProblem(error) === null ? error : '';

  if (step === 'backup-used') {
    return (
      <AuthScreen title="Angemeldet">
        <Stack.Screen options={{ title: 'Anmelden' }} />
        <Card style={styles.form}>
          <Notice kind="success">{BACKUP_USED}</Notice>
          <LoadError message={error} />
          <Button ref={focusOnMount} label="Weiter" stretch onPress={() => run(done)} busy={busy} />
        </Card>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title={step === 'code' ? 'Zweiter Schritt' : 'Anmelden'} reveal={reveal}>
      <Stack.Screen options={{ title: 'Anmelden' }} />
      {step === 'code' ? (
        <TwoFactorStep
          onDone={async (kind) => {
            if (kind === 'backup') setStep('backup-used');
            else await done();
          }}
          onRestart={restart}
        />
      ) : (
        <>
          <LoadError message={notice} />
          {deleted !== null && <DeletedNotice localDataRemoved={deleted.localDataRemoved} />}
          <Card style={styles.form}>
            <Field
              label="E-Mail"
              required
              value={email}
              onChangeText={setEmail}
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              // Zurück aus dem zweiten Schritt: Fokus wieder ins Formular.
              autoFocus={returned}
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
          {banned !== '' && (
            // Unter der Karte: So rückt nichts unter den Finger, der gerade „Anmelden“ traf.
            <BannedAccount
              key={banned}
              email={banned}
              onDeleted={(localDataRemoved) => {
                setBanned('');
                setError('');
                setPassword('');
                setDeleted({ localDataRemoved });
              }}
            />
          )}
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

/** Der Auslöser ist mit der Löschung verschwunden: Fokus auf die Bestätigung. */
function DeletedNotice({ localDataRemoved }: { localDataRemoved: boolean }) {
  return (
    <View ref={moveFocus} {...({ tabIndex: -1 } as object)}>
      <Notice kind="success">
        {localDataRemoved
          ? 'Dein Konto wurde gelöscht.'
          : 'Dein Konto wurde gelöscht. Daten auf diesem Gerät ließen sich nicht entfernen, lösche dafür die App.'}
      </Notice>
    </View>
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
