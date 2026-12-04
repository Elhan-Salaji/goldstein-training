/**
 * Community-Reiter (Entwurf „Feed A“): Folge-Anfragen, Feed mit eigenen
 * Workouts und denen der Gefolgten, Suche. Ohne Profil zuerst das Anlegen.
 * Nur mit Netz.
 */
import type { FeedItem, FollowRequest, Profile } from '@gt/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FeedCard } from '../../community/FeedCard.tsx';
import { errorText, network } from '../../lib/api.ts';
import { countLabel } from '../../lib/format.ts';
import { Body, Button, colors, ErrorText, Heading, Loading, Screen } from '../../ui/components.tsx';
import { Icon } from '../../ui/icons.tsx';

const PAGE = 20;

export default function CommunityTab() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());

  const loadFeed = useCallback(async (before: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE) });
    if (before !== null) params.set('before', before);
    const page = await network<FeedItem[]>('GET', `/feed?${params.toString()}`);
    setFeed((previous) => (before === null || previous === null ? page : [...previous, ...page]));
    setMore(page.length === PAGE);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setError('');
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
          setError(errorText(caught));
        });
    }, [loadFeed]),
  );

  const header = (
    <View style={styles.header}>
      <Heading>Community</Heading>
      {profile !== null && profile !== undefined && (
        <Pressable
          role="button"
          aria-label="Personen suchen"
          onPress={() => {
            router.push('/community/suche');
          }}
          style={styles.icon}
        >
          <Icon name="search" color={colors.text} />
        </Pressable>
      )}
    </View>
  );

  if (profile === undefined) {
    return (
      <Screen>
        {header}
        {error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}
      </Screen>
    );
  }

  if (profile === null) {
    return (
      <Screen>
        {header}
        <Body>
          Leg ein Community-Profil mit Nutzernamen an. Dann kannst du anderen folgen, ihre Workouts
          sehen, liken und kommentieren.
        </Body>
        <Body muted>
          Du entscheidest, wer deine Workouts sieht. Notizen und Körpermaße sieht nie jemand in der
          Community.
        </Body>
        <Button
          label="Profil anlegen"
          stretch
          onPress={() => {
            router.push('/community/profil');
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {requests.length > 0 && (
        <Pressable
          role="link"
          onPress={() => {
            router.push('/community/anfragen');
          }}
          style={styles.banner}
        >
          <View style={styles.dot} />
          <Text style={styles.bannerText}>
            {countLabel(requests.length, 'Folge-Anfrage', 'Folge-Anfragen')}
          </Text>
          <Text style={styles.bannerLink}>Ansehen</Text>
        </Pressable>
      )}
      <ErrorText>{error}</ErrorText>
      {feed === null ? (
        error === '' && <Loading />
      ) : feed.length === 0 ? (
        <View style={{ gap: 12 }}>
          <Body muted>
            Noch nichts zu sehen. Folge anderen, dann stehen ihre Workouts hier, zusammen mit
            deinen.
          </Body>
          <Button
            label="Personen suchen"
            variant="secondary"
            onPress={() => {
              router.push('/community/suche');
            }}
          />
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {feed.map((item) => (
            <FeedCard key={item.id} item={item} now={now} onError={setError} />
          ))}
        </View>
      )}
      {more && feed !== null && (
        <Button
          label="Ältere laden"
          variant="secondary"
          onPress={() => {
            const last = feed.at(-1);
            if (last === undefined) return;
            loadFeed(last.startedAt).catch((caught: unknown) => {
              setError(errorText(caught));
            });
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  bannerText: { color: colors.text, fontSize: 14, flex: 1 },
  bannerLink: { color: colors.accent, fontSize: 14 },
});
