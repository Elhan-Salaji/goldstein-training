import { Redirect, router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { download } from '../account/download.ts';
import { NameForm } from '../account/NameForm.tsx';
import { api, errorText } from '../lib/api.ts';
import { hasFeature } from '../lib/features.ts';
import { LEGAL_URLS } from '../lib/legal.ts';
import { useSession } from '../lib/session.tsx';
import { useReturnFocus } from '../ui/a11y.ts';
import { PRESS_DELAY_MS } from '../ui/press-guard.ts';
import { color, type } from '../ui/theme.ts';
import { Card, CardList, ListRow } from '../ui/Card.tsx';
import { Body, Button, Field, Loading, Screen, Section } from '../ui/components.tsx';
import { ConfirmPanel, LoadError } from '../ui/feedback.tsx';
import { clearDrafts } from '../workout/saving.ts';

/** Eigenes Konto: Export (Art. 15/20 DSGVO), Abmelden, Löschen (Art. 17, Store-Pflicht). */
export default function Account() {
  const { me, refresh, signOut } = useSession();
  const [busy, setBusy] = useState<'json' | 'csv' | 'delete' | 'signout' | null>(null);
  // Jede Meldung steht bei ihrem Auslöser.
  const [failure, setFailure] = useState<{ kind: string; message: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const deleteButton = useReturnFocus(confirming);

  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;

  const run = (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind);
    setFailure(null);
    action()
      .catch((caught: unknown) => {
        setFailure({ kind, message: errorText(caught) });
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const deleteAccount = () => {
    run('delete', async () => {
      await api('POST', '/api/auth/delete-user', { password });
      clearDrafts();
      // Folgetipps treffen noch den gesperrten Button, nicht „Anmelden“ darunter.
      await new Promise((done) => setTimeout(done, PRESS_DELAY_MS));
      await refresh();
      router.replace('/anmelden');
    });
  };

  const links = [
    me.roles.includes('trainer') && { href: '/trainer' as const, label: 'Zum Trainer-Bereich' },
    me.roles.includes('admin') && { href: '/admin/uebungen' as const, label: 'Zum Admin-Bereich' },
    hasFeature(me, 'koerpermasse') && { href: '/koerpermasse' as const, label: 'Körpermaße' },
  ].filter((link) => link !== false);

  const failed = (...kinds: string[]) =>
    failure !== null && kinds.includes(failure.kind) ? failure.message : '';

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Konto' }} />
      <Text style={styles.who}>
        {me.name} · {me.email}
      </Text>
      {links.length > 0 && (
        <CardList>
          {links.map((link) => (
            <ListRow key={link.href} role="link" href={link.href} title={link.label} />
          ))}
        </CardList>
      )}

      <NameForm current={me.name} onSaved={refresh} />

      <Section title="Rechtliches">
        <CardList>
          {[
            { href: LEGAL_URLS.datenschutz, label: 'Datenschutzerklärung' },
            { href: LEGAL_URLS.nutzungsbedingungen, label: 'Nutzungsbedingungen' },
            { href: LEGAL_URLS.impressum, label: 'Impressum' },
            { href: LEGAL_URLS.kontakt, label: 'Kontakt' },
            { href: '/lizenzen' as const, label: 'Lizenzen' },
          ].map((link) => (
            <ListRow key={link.label} role="link" href={link.href} title={link.label} />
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
          <LoadError message={failed('json', 'csv')} />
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

      <LoadError message={failed('signout')} />

      <Section title="Konto löschen">
        {confirming ? (
          <ConfirmPanel
            text="Das löscht dein Konto mit allen Workouts, Routinen, Rekorden und Bildern sofort und endgültig. Lade vorher deine Daten herunter, wenn du sie behalten willst."
            confirmLabel="Konto endgültig löschen"
            cancelLabel="Abbrechen"
            stacked
            busy={busy === 'delete'}
            error={failed('delete')}
            onConfirm={deleteAccount}
            onCancel={() => {
              setConfirming(false);
              setPassword('');
              setFailure(null);
            }}
          >
            <Field
              label="Passwort zur Bestätigung"
              required
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
            />
          </ConfirmPanel>
        ) : (
          <Button
            ref={deleteButton}
            label="Konto löschen …"
            variant="danger"
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { ...type.bodySmall, color: color.textMuted },
});
