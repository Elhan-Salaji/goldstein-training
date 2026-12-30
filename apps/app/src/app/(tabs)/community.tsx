/**
 * Community-Reiter (Entwurf „Feed A“): Folge-Anfragen, Feed mit eigenen
 * Workouts und denen der Gefolgten, Suche. Ohne Profil zuerst das Anlegen.
 * Nur mit Netz.
 */
import type { FeedItem, FollowRequest, Profile } from '@gt/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FeedCard } from '../../community/FeedCard.tsx';
import { errorText, network } from '../../lib/api.ts';
import { countLabel } from '../../lib/format.ts';
import { Card, CardList, ListRow } from '../../ui/Card.tsx';
import { Body, Button, Heading, Loading, Screen } from '../../ui/components.tsx';
import { IconButton } from '../../ui/controls.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { color, type } from '../../ui/theme.ts';

const PAGE = 20;

export default function CommunityTab() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [olderError, setOlderError] = useState('');
  const [now, setNow] = useState(() => new Date());

  const loadFeed = useCallback(async (before: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE) });
    if (before !== null) params.set('before', before);
    const page = await network<FeedItem[]>('GET', `/feed?${params.toString()}`);
    setFeed((previous) => (before === null || previous === null ? page : [...previous, ...page]));
    setMore(page.length === PAGE);
  }, []);

  const reload = useCallback(() => {
    setError('');
    setLoadError('');
    setOlderError('');
    setNow(new Date());
    network<Profile | null>('GET', '/profile')
      .then(async (own) => {
        setProfile(own);
        if (own === null) return;
        const [open] = await Promise.all([
          network<FollowRequest[]>('GET', '/follow-requests'),
          loadFeed(null),
        ]);
        setRequests(open);
      })
      .catch((caught: unknown) => {
        setLoadError(errorText(caught));
      });
  }, [loadFeed]);
  useFocusEffect(reload);

  const loadOlder = () => {
    const last = feed?.at(-1);
    if (last === undefined) return;
    setOlderError('');
    loadFeed(last.startedAt).catch((caught: unknown) => {
      setOlderError(errorText(caught));
    });
  };

  const header = (
    <View style={styles.header}>
      <Heading>Community</Heading>
      {profile !== null && profile !== undefined && (
        <IconButton
          icon="search"
          label="Personen suchen"
          onPress={() => {
            router.push('/community/suche');
          }}
        />
      )}
    </View>
  );

  if (profile === undefined) {
    return (
      <Screen>
        {header}
        {loadError === '' ? <Loading /> : <LoadError message={loadError} onRetry={reload} />}
      </Screen>
    );
  }

  if (profile === null) {
    return (
      <Screen>
        {header}
        <Card>
          <Body>
            Leg ein Community-Profil mit Nutzernamen an. Dann kannst du anderen folgen, ihre
            Workouts sehen, liken und kommentieren.
          </Body>
          <Body muted>
            Du entscheidest, wer deine Workouts sieht. Notizen und Körpermaße sieht nie jemand in
            der Community.
          </Body>
          <Button
            label="Profil anlegen"
            stretch
            onPress={() => {
              router.push('/community/profil');
            }}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {requests.length > 0 && (
        <CardList>
          <ListRow
            role="link"
            title={countLabel(requests.length, 'Folge-Anfrage', 'Folge-Anfragen')}
            trailing={<Text style={styles.bannerLink}>Ansehen</Text>}
            onPress={() => {
              router.push('/community/anfragen');
            }}
          />
        </CardList>
      )}
      <LoadError message={loadError} onRetry={reload} />
      <LoadError message={error} />
      {feed === null ? (
        loadError === '' && <Loading />
      ) : feed.length === 0 ? (
        <EmptyState
          icon="community"
          action={
            <Button
              label="Personen suchen"
              onPress={() => {
                router.push('/community/suche');
              }}
            />
          }
        >
          Noch nichts zu sehen. Folge anderen, dann stehen ihre Workouts hier, zusammen mit deinen.
        </EmptyState>
      ) : (
        feed.map((item) => <FeedCard key={item.id} item={item} now={now} onError={setError} />)
      )}
      <LoadError message={olderError} onRetry={loadOlder} />
      {more && feed !== null && (
        <Button label="Ältere laden" variant="secondary" onPress={loadOlder} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bannerLink: { ...type.bodySmallStrong, color: color.accent },
});
