/** Trainer-Bereich: offene Anfragen annehmen oder ablehnen, Kunden öffnen. */
import type { TrainerLink } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import { TRAINER_SHARING_NOTE } from '../../trainer/copy.ts';
import { type ClientLink, trainerView } from '../../trainer/links.ts';
import { Card, CardList, ListRow } from '../../ui/Card.tsx';
import { Body, Button, Heading, Loading, Row, Screen, Section } from '../../ui/components.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { color, type } from '../../ui/theme.ts';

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
      <Heading>Trainer-Bereich</Heading>
      <Row>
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
      </Row>
      <LoadError
        message={error}
        onRetry={
          links === null
            ? () => {
                setError('');
                load().catch((caught: unknown) => {
                  setError(errorText(caught));
                });
              }
            : undefined
        }
      />
      {view === null ? (
        error === '' && <Loading />
      ) : (
        <>
          <Section title="Anfragen">
            {view.requests.length === 0 ? (
              <EmptyState icon="community">Keine offenen Anfragen.</EmptyState>
            ) : (
              <>
                <Body muted>{TRAINER_SHARING_NOTE}</Body>
                {view.requests.map((link) => (
                  <Card key={link.id}>
                    <Text style={styles.name}>{link.partner.name}</Text>
                    <Text style={styles.meta}>
                      {link.partner.email} · angefragt am {day(link.requestedAt)}
                    </Text>
                    <Row>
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
                    </Row>
                  </Card>
                ))}
              </>
            )}
          </Section>

          <Section title="Kunden">
            {view.clients.length === 0 ? (
              <EmptyState icon="profile">
                Noch keine Kunden. Kunden fragen dich in der App über deine E-Mail-Adresse an.
              </EmptyState>
            ) : (
              <CardList>
                {view.clients.map((link) => (
                  <ListRow
                    key={link.id}
                    href={`/trainer/kunde/${link.partner.id}`}
                    title={link.partner.name}
                    meta={link.partner.email}
                  >
                    {link.decidedAt !== null && (
                      <Text style={styles.meta}>seit {day(link.decidedAt)}</Text>
                    )}
                  </ListRow>
                ))}
              </CardList>
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { ...type.bodyStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
