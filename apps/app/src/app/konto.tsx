import { Redirect, router, Stack } from 'expo-router';
import { useState } from 'react';
import { download } from '../account/download.ts';
import { api, errorText } from '../lib/api.ts';
import { hasFeature } from '../lib/features.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { useSession } from '../lib/session.tsx';
import {
  Body,
  Button,
  ErrorText,
  Field,
  Heading,
  Loading,
  Screen,
  TextLink,
} from '../ui/components.tsx';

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
      await refresh();
      router.replace('/anmelden');
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Konto' }} />
      <Heading>Konto</Heading>
      <Body>
        {me.name} · {me.email}
      </Body>
      {me.roles.includes('trainer') && <TextLink href="/trainer">Zum Trainer-Bereich</TextLink>}
      {me.roles.includes('admin') && <TextLink href="/admin/uebungen">Zum Admin-Bereich</TextLink>}
      {hasFeature(me, 'koerpermasse') && <TextLink href="/koerpermasse">Körpermaße</TextLink>}

      <Heading>Rechtliches</Heading>
      <TextLink href={LEGAL_URLS.datenschutz}>Datenschutzerklärung</TextLink>
      <TextLink href={LEGAL_URLS.nutzungsbedingungen}>Nutzungsbedingungen</TextLink>
      <TextLink href={LEGAL_URLS.impressum}>Impressum</TextLink>
      <TextLink href="/lizenzen">Lizenzen</TextLink>

      <Heading>Deine Daten</Heading>
      <Body muted>
        Lade alles herunter, was du in der App gespeichert hast: als JSON (vollständig) oder alle
        Sätze als CSV für Tabellen und andere Apps.
      </Body>
      <Button
        label="Alle Daten (JSON)"
        variant="secondary"
        busy={busy === 'json'}
        onPress={() => {
          run('json', () => download('/account/export', 'goldstein-training.json'));
        }}
      />
      <Button
        label="Workouts (CSV)"
        variant="secondary"
        busy={busy === 'csv'}
        onPress={() => {
          run('csv', () => download('/account/export/workouts.csv', 'goldstein-training.csv'));
        }}
      />

      <Button
        label="Abmelden"
        variant="secondary"
        busy={busy === 'signout'}
        onPress={() => {
          run('signout', async () => {
            await signOut();
            router.replace('/anmelden');
          });
        }}
      />

      <Heading>Konto löschen</Heading>
      {confirming ? (
        <>
          <Body>
            Das löscht dein Konto mit allen Workouts, Routinen, Rekorden und Bildern sofort und
            endgültig. Lade vorher deine Daten herunter, wenn du sie behalten willst.
          </Body>
          <Field
            label="Passwort zur Bestätigung"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
          />
          <ErrorText>{error}</ErrorText>
          <Button
            label="Konto endgültig löschen"
            variant="danger"
            busy={busy === 'delete'}
            onPress={deleteAccount}
          />
          <Button
            label="Abbrechen"
            variant="secondary"
            onPress={() => {
              setConfirming(false);
              setPassword('');
            }}
          />
        </>
      ) : (
        <Button
          label="Konto löschen …"
          variant="danger"
          onPress={() => {
            setConfirming(true);
          }}
        />
      )}
      {!confirming && <ErrorText>{error}</ErrorText>}
    </Screen>
  );
}
