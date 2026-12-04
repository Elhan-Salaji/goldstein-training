/** Trainer-Bereich: offene Anfragen annehmen oder ablehnen, Kunden öffnen. */
import type { TrainerLink } from '@gt/contracts';
import { Link, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import { TRAINER_SHARING_NOTE } from '../../trainer/copy.ts';
import { type ClientLink, trainerView } from '../../trainer/links.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Heading,
  Loading,
  Screen,
  SectionTitle,
} from '../../ui/components.tsx';

const day = (at: string) => formatShortDay(berlinDay(new Date(at)));

export default function TrainerStart() {
  const { me, signOut } = useSession();
  const [links, setLinks] = useState<TrainerLink[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLinks(await network<TrainerLink[]>('GET', '/trainer-links'));
  }, []);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const decide = (link: ClientLink, action: 'accept' | 'decline') => {
    setBusy(`${link.id}:${action}`);
    setError('');
    network('POST', `/trainer-links/${link.id}/${action}`)
      .then(load)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const view = links === null ? null : trainerView(links);

  return (
    <Screen wide>
      <View style={styles.header}>
        <Heading>Trainer-Bereich</Heading>
        <View style={styles.actions}>
          {me?.roles.includes('admin') === true && (
            <Button
              label="Admin-Bereich"
              variant="secondary"
              onPress={() => {
                router.push('/admin/uebungen');
              }}
            />
          )}
          <Button label="Abmelden" variant="secondary" onPress={() => void signOut()} />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {view === null ? (
        error === '' && <Loading />
      ) : (
        <>
          <View style={{ gap: 8 }}>
            <SectionTitle>Anfragen</SectionTitle>
            {view.requests.length === 0 ? (
              <Body muted>Keine offenen Anfragen.</Body>
            ) : (
              <>
                <Body muted>{TRAINER_SHARING_NOTE}</Body>
                {view.requests.map((link) => (
                  <View key={link.id} style={styles.request}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.name}>{link.partner.name}</Text>
                      <Text style={styles.meta}>
                        {link.partner.email} · angefragt am {day(link.requestedAt)}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      <Button
                        label="Annehmen"
                        accessibilityLabel={`Anfrage von ${link.partner.name} annehmen`}
                        busy={busy === `${link.id}:accept`}
                        onPress={() => {
                          decide(link, 'accept');
                        }}
                      />
                      <Button
                        label="Ablehnen"
                        variant="secondary"
                        accessibilityLabel={`Anfrage von ${link.partner.name} ablehnen`}
                        busy={busy === `${link.id}:decline`}
                        onPress={() => {
                          decide(link, 'decline');
                        }}
                      />
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>

          <View style={{ gap: 8 }}>
            <SectionTitle>Kunden</SectionTitle>
            {view.clients.length === 0 ? (
              <Body muted>
                Noch keine Kunden. Kunden fragen dich in der App über deine E-Mail-Adresse an.
              </Body>
            ) : (
              view.clients.map((link) => (
                <Link key={link.id} href={`/trainer/kunde/${link.partner.id}`} asChild>
                  <Pressable role="link" style={styles.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.name}>{link.partner.name}</Text>
                      <Text style={styles.meta}>{link.partner.email}</Text>
                    </View>
                    {link.decidedAt !== null && (
                      <Text style={styles.meta}>seit {day(link.decidedAt)}</Text>
                    )}
                  </Pressable>
                </Link>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  request: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
});
