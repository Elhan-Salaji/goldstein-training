/**
 * Profil einer Person (Entwurf „Profil einer anderen Person“): Zahlen,
 * Folgen, sichtbare Workouts. Im „…“-Menü Melden und Blockieren.
 */
import type { FeedItem, Profile } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../../community/Avatar.tsx';
import { REPORT_REASONS } from '../../../community/format.ts';
import { ApiError, errorText, network } from '../../../lib/api.ts';
import {
  countLabel,
  formatKg,
  formatMinutes,
  formatNumber,
  formatWhen,
} from '../../../lib/format.ts';
import { ActionSheet, type SheetAction } from '../../../ui/ActionSheet.tsx';
import {
  Body,
  Button,
  colors,
  corner,
  ErrorText,
  Heading,
  Label,
  Loading,
  Screen,
} from '../../../ui/components.tsx';
import { Icon } from '../../../ui/icons.tsx';

type Sheet = 'menu' | 'report' | null;

export default function PersonScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [workouts, setWorkouts] = useState<FeedItem[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [now] = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      const [found, list] = await Promise.all([
        network<Profile>('GET', `/profiles/${userId}`),
        network<FeedItem[]>('GET', `/profiles/${userId}/workouts?limit=20`),
      ]);
      setProfile(found);
      setWorkouts(list);
    } catch (caught) {
      // 404: gibt es nicht oder blockiert (in eine der beiden Richtungen).
      if (caught instanceof ApiError && caught.status === 404) setProfile(null);
      else throw caught;
    }
  }, [userId]);

  useEffect(() => {
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  if (profile === undefined) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }
  if (profile === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Profil' }} />
        <Body muted>Dieses Profil ist nicht verfügbar.</Body>
      </Screen>
    );
  }

  const run = (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    action()
      .then(async () => {
        if (done !== undefined) setNotice(done);
        await load();
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const { relation } = profile;
  const followLabel =
    relation.following === 'accepted'
      ? 'Entfolgen'
      : relation.following === 'pending'
        ? 'Anfrage zurückziehen'
        : 'Folgen';

  const menu: SheetAction[] =
    sheet === 'menu'
      ? [
          {
            label: 'Melden',
            onPress: () => {
              setSheet('report');
            },
          },
          {
            label: 'Blockieren',
            danger: true,
            onPress: () => {
              setBusy(true);
              network('POST', `/profiles/${profile.userId}/block`)
                .then(() => {
                  router.back();
                })
                .catch((caught: unknown) => {
                  setError(errorText(caught));
                  setBusy(false);
                });
            },
          },
        ]
      : REPORT_REASONS.map((reason) => ({
          label: reason,
          onPress: () => {
            run(
              () =>
                network('POST', '/reports', {
                  targetType: 'user',
                  targetId: profile.userId,
                  reason,
                }),
              'Danke. Ein Admin sieht sich die Meldung an.',
            );
          },
        }));

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: profile.username === '' ? 'Profil' : `@${profile.username}`,
          ...(relation.self
            ? {}
            : {
                headerRight: () => (
                  <Pressable
                    role="button"
                    aria-label="Weitere Aktionen: Melden, Blockieren"
                    onPress={() => {
                      setSheet('menu');
                    }}
                    style={styles.icon}
                  >
                    <Icon name="more" color={colors.text} />
                  </Pressable>
                ),
              }),
        }}
      />
      <View style={styles.head}>
        <Avatar name={profile.displayName} size={72} />
        <View style={{ flex: 1, gap: 4 }}>
          <Heading>{profile.displayName}</Heading>
          {profile.bio !== '' && <Text style={styles.meta}>{profile.bio}</Text>}
          {relation.followsMe === 'accepted' && <Text style={styles.meta}>Folgt dir</Text>}
        </View>
      </View>
      <View style={styles.numbers}>
        <Count label="Workouts" value={profile.workouts} />
        <Count label="Follower" value={profile.followers} />
        <Count label="Folgt" value={profile.following} />
      </View>
      {relation.self ? (
        <Button
          label="Profil bearbeiten"
          variant="secondary"
          stretch
          onPress={() => {
            router.push('/community/profil');
          }}
        />
      ) : (
        <>
          <Button
            label={followLabel}
            variant={relation.following === 'none' ? 'primary' : 'secondary'}
            stretch
            busy={busy}
            onPress={() => {
              run(() =>
                network(
                  relation.following === 'none' ? 'POST' : 'DELETE',
                  `/profiles/${profile.userId}/follow`,
                ),
              );
            }}
          />
          <Body muted>
            {profile.privacy === 'public'
              ? 'Öffentliches Profil: Folgen geht ohne Bestätigung.'
              : relation.following === 'accepted'
                ? `Du folgst ${profile.displayName}.`
                : `${profile.displayName} bestätigt Anfragen selbst. Danach siehst du auch Workouts für Follower.`}
          </Body>
        </>
      )}
      <ErrorText>{error}</ErrorText>
      {notice !== '' && <Body muted>{notice}</Body>}

      <View style={{ gap: 4 }}>
        <Text role="heading" aria-level={2} style={styles.section}>
          Workouts
        </Text>
        {workouts.length === 0 ? (
          <Body muted>Keine sichtbaren Workouts.</Body>
        ) : (
          workouts.map((item) => (
            <Pressable
              key={item.id}
              role="link"
              onPress={() => {
                router.push(`/community/workout/${item.id}`);
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.meta}>
                  {[
                    formatWhen(item.startedAt, now),
                    formatMinutes(item.startedAt, item.endedAt),
                    item.volumeKg > 0 ? formatKg(item.volumeKg) : '',
                  ]
                    .filter((part) => part !== '')
                    .join(' · ')}
                </Text>
              </View>
              {item.recordCount > 0 && (
                <Text style={styles.badge}>
                  {countLabel(item.recordCount, 'Rekord', 'Rekorde')}
                </Text>
              )}
            </Pressable>
          ))
        )}
      </View>
      <ActionSheet
        title={sheet === null ? null : sheet === 'menu' ? profile.displayName : 'Warum meldest du?'}
        actions={menu}
        onClose={() => {
          setSheet(null);
        }}
      />
    </Screen>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={styles.number}>{formatNumber(value, 0)}</Text>
      <Label>{label}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  numbers: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  number: { color: colors.text, fontSize: 20, fontWeight: '700' },
  section: { color: colors.text, fontSize: 15, fontWeight: '700', textTransform: 'uppercase' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  badge: {
    backgroundColor: colors.accent,
    borderRadius: corner.badge,
    // Text rundet unter iOS nur mit overflow hidden ab.
    overflow: 'hidden',
    color: colors.background,
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 4,
    paddingHorizontal: 8,
    textTransform: 'uppercase',
  },
});
