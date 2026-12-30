/**
 * Zwei-Faktor-Anmeldung einrichten. Admin- und Trainer-Bereich verlangen sie
 * (ADR 0005), die API lehnt die Rolle sonst ab.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Card } from '../ui/Card.tsx';
import { Body, Button, Field, Heading, Screen } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { color, radius, space, stroke, type } from '../ui/theme.ts';

// „monospace“ kennt iOS nicht.
const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

interface EnableResponse {
  totpURI: string;
  backupCodes: string[];
}

/** Liest das Geheimnis aus otpauth://totp/...?secret=..., zum Abtippen in die App. */
function secretOf(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

export function TwoFactorSetup({ area, next }: { area: string; next: Href }) {
  const { refresh } = useSession();
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<EnableResponse | null>(null);
  const [code, setCode] = useState('');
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

  const start = () => {
    run(async () => {
      setSetup(await api<EnableResponse>('POST', '/api/auth/two-factor/enable', { password }));
      setPassword('');
    });
  };

  const confirm = () => {
    run(async () => {
      await api('POST', '/api/auth/two-factor/verify-totp', { code: code.trim() });
      await refresh();
      router.replace(next);
    });
  };

  return (
    <Screen>
      <Heading>Zwei-Faktor-Anmeldung</Heading>
      {setup === null ? (
        <Card style={styles.step}>
          <Body muted>
            Für den {area} brauchst du eine Authenticator-App (z. B. 2FAS, Aegis oder die
            Passwort-App deines Telefons). Bestätige zuerst dein Passwort.
          </Body>
          <Field
            label="Passwort"
            required
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            onSubmitEditing={start}
          />
          <LoadError message={error} />
          <Button label="Weiter" stretch onPress={start} busy={busy} />
        </Card>
      ) : (
        <Card style={styles.step}>
          <Body>Trage diesen Schlüssel in deiner Authenticator-App ein:</Body>
          <Text selectable style={styles.secret}>
            {secretOf(setup.totpURI)}
          </Text>
          <Body muted>
            Bewahre die Ersatzcodes getrennt vom Telefon auf. Bei der Anmeldung lassen sie sich
            derzeit nicht eingeben, ohne die Authenticator-App kommst du also nicht ins Konto.
          </Body>
          <View style={styles.codes}>
            {setup.backupCodes.map((backup) => (
              <Text key={backup} selectable style={styles.code}>
                {backup}
              </Text>
            ))}
          </View>
          <Field
            label="Code aus der App"
            required
            value={code}
            onChangeText={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onSubmitEditing={confirm}
          />
          <LoadError message={error} />
          <Button label="Aktivieren" stretch onPress={confirm} busy={busy} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { gap: space[4] },
  secret: {
    ...type.dataLarge,
    fontFamily: MONO,
    color: color.textPrimary,
    letterSpacing: 2,
    padding: space[3],
    backgroundColor: color.background,
    borderWidth: stroke.thin,
    borderColor: color.borderSubtle,
    borderRadius: radius.sm,
  },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  code: {
    ...type.bodySmall,
    fontFamily: MONO,
    color: color.textPrimary,
    padding: space[2],
    backgroundColor: color.background,
    borderWidth: stroke.thin,
    borderColor: color.borderSubtle,
    borderRadius: radius.sm,
  },
});
