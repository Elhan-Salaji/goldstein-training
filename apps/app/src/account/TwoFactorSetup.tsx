/**
 * Zwei-Faktor-Anmeldung einrichten. Admin- und Trainer-Bereich verlangen sie
 * (ADR 0005), die API lehnt die Rolle sonst ab.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Body, Button, colors, ErrorText, Field, Heading, Screen } from '../ui/components.tsx';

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
        <>
          <Body muted>
            Für den {area} brauchst du eine Authenticator-App (z. B. 2FAS, Aegis oder die
            Passwort-App deines Telefons). Bestätige zuerst dein Passwort.
          </Body>
          <Field
            label="Passwort"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            onSubmitEditing={start}
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Weiter" onPress={start} busy={busy} />
        </>
      ) : (
        <>
          <Body>Trage diesen Schlüssel in deiner Authenticator-App ein:</Body>
          <Text selectable style={styles.secret}>
            {secretOf(setup.totpURI)}
          </Text>
          <Body muted>
            Bewahre die Ersatzcodes getrennt vom Telefon auf. Jeder Code gilt einmal, falls du
            keinen Zugriff auf die App hast.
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
            value={code}
            onChangeText={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onSubmitEditing={confirm}
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Aktivieren" onPress={confirm} busy={busy} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  secret: {
    color: colors.accent,
    fontSize: 18,
    fontFamily: 'monospace',
    letterSpacing: 2,
    padding: 12,
    backgroundColor: colors.surface,
  },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  code: {
    color: colors.text,
    fontFamily: 'monospace',
    padding: 6,
    backgroundColor: colors.surface,
  },
});
