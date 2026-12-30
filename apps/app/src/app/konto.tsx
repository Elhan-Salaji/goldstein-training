import { Redirect, router, Stack } from 'expo-router';
import { NO_HEADER_TITLE } from '../ui/header-title.tsx';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { download } from '../account/download.ts';
import { NameForm } from '../account/NameForm.tsx';
import { api, errorText } from '../lib/api.ts';
import { hasFeature } from '../lib/features.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { useSession } from '../lib/session.tsx';
import { Card, CardList } from '../ui/Card.tsx';
import {
  Body,
  Button,
  Field,
  Heading,
  Loading,
  Screen,
  Section,
  TextLink,
} from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { space } from '../ui/theme.ts';
import { clearDrafts } from '../workout/saving.ts';

/** Eigenes Konto: Export (Art. 15/20 DSGVO), Abmelden, Löschen (Art. 17, Store-Pflicht). */
export default function Account() {
  const { me, refresh, signOut } = useSession();
  const [busy, setBusy] = useState<'json' | 'csv' | 'delete' | 'signout' | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');

  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;

  const run = (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind);
    setError('');
    action()
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const deleteAccount = () => {
    run('delete', async () => {
      await api('POST', '/api/auth/delete-user', { password });
      clearDrafts();
      await refresh();
      router.replace('/anmelden');
    });
  };

  const links = [
    me.roles.includes('trainer') && { href: '/trainer' as const, label: 'Zum Trainer-Bereich' },
    me.roles.includes('admin') && { href: '/admin/uebungen' as const, label: 'Zum Admin-Bereich' },
    hasFeature(me, 'koerpermasse') && { href: '/koerpermasse' as const, label: 'Körpermaße' },
  ].filter((link) => link !== false);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Konto', ...NO_HEADER_TITLE }} />
      <Heading>Konto</Heading>
      <Card>
        <Body>
          {me.name} · {me.email}
        </Body>
        {links.map((link) => (
          <TextLink key={link.href} href={link.href}>
            {link.label}
          </TextLink>
        ))}
      </Card>

      <Section title="Name">
        <NameForm current={me.name} onSaved={refresh} />
      </Section>

      <Section title="Rechtliches">
        <CardList>
          {[
            { href: LEGAL_URLS.datenschutz, label: 'Datenschutzerklärung' },
            { href: LEGAL_URLS.nutzungsbedingungen, label: 'Nutzungsbedingungen' },
            { href: LEGAL_URLS.impressum, label: 'Impressum' },
            { href: '/lizenzen' as const, label: 'Lizenzen' },
          ].map((link) => (
            <View key={link.label} style={styles.linkRow}>
              <TextLink href={link.href}>{link.label}</TextLink>
            </View>
          ))}
        </CardList>
      </Section>

      <Section title="Deine Daten">
        <Card>
          <Body muted>
            Lade alles herunter, was du in der App gespeichert hast: als JSON (vollständig) oder
            alle Sätze als CSV für Tabellen und andere Apps.
          </Body>
          <Button
            label="Alle Daten (JSON)"
            variant="secondary"
            stretch
            compact
            busy={busy === 'json'}
            onPress={() => {
              run('json', () => download('/account/export', 'goldstein-training.json'));
            }}
          />
          <Button
            label="Workouts (CSV)"
            variant="secondary"
            stretch
            compact
            busy={busy === 'csv'}
            onPress={() => {
              run('csv', () => download('/account/export/workouts.csv', 'goldstein-training.csv'));
            }}
          />
        </Card>
      </Section>

      <Button
        label="Abmelden"
        variant="secondary"
        stretch
        compact
        busy={busy === 'signout'}
        onPress={() => {
          run('signout', async () => {
            await signOut();
            router.replace('/anmelden');
          });
        }}
      />

      <Section title="Konto löschen">
        {confirming ? (
          <Card variant="danger" style={styles.confirm}>
            <Body>
              Das löscht dein Konto mit allen Workouts, Routinen, Rekorden und Bildern sofort und
              endgültig. Lade vorher deine Daten herunter, wenn du sie behalten willst.
            </Body>
            <Field
              label="Passwort zur Bestätigung"
              required
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
            />
            <LoadError message={error} />
            <Button
              label="Konto endgültig löschen"
              variant="danger"
              stretch
              compact
              busy={busy === 'delete'}
              onPress={deleteAccount}
            />
            <Button
              label="Abbrechen"
              variant="secondary"
              stretch
              compact
              onPress={() => {
                setConfirming(false);
                setPassword('');
              }}
            />
          </Card>
        ) : (
          <Button
            label="Konto löschen …"
            variant="danger"
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
      </Section>
      {!confirming && <LoadError message={error} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  linkRow: { paddingHorizontal: space[4] },
  confirm: { gap: space[3] },
});
