/**
 * Profil einer Person (Entwurf „Profil einer anderen Person“): Zahlen,
 * Folgen, sichtbare Workouts. Im „…“-Menü Melden und Blockieren.
 */
import { PLAIN_HEADER_TITLE } from '../../../ui/header-title.tsx';
import { type FeedItem, type Profile, REPORT_REASONS } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../../community/Avatar.tsx';
import { FilterNotice } from '../../../community/FilterNotice.tsx';
import { ReportForm, type ReportTarget } from '../../../community/ReportForm.tsx';
import { ApiError, errorText, network } from '../../../lib/api.ts';
import {
  countLabel,
  formatKg,
  formatMinutes,
  formatNumber,
  formatWhen,
} from '../../../lib/format.ts';
import { useReturnFocus } from '../../../ui/a11y.ts';
import { ActionSheet, type SheetAction } from '../../../ui/ActionSheet.tsx';
import { Card, CardList, ListRow } from '../../../ui/Card.tsx';
import { Body, Button, Heading, Label, Loading, Screen, Section } from '../../../ui/components.tsx';
import { IconButton } from '../../../ui/controls.tsx';
import { Badge, ConfirmPanel, EmptyState, LoadError, Notice } from '../../../ui/feedback.tsx';
import { color, space, stroke, type } from '../../../ui/theme.ts';

type Sheet = 'menu' | 'report' | ReportTarget | null;

export default function PersonScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [workouts, setWorkouts] = useState<FeedItem[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const menuButton = useReturnFocus(confirmBlock);
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);
  const followButton = useReturnFocus(confirmUnfollow);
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
    return (
      <Screen>
        {error === '' ? (
          <Loading />
        ) : (
          <LoadError
            message={error}
            onRetry={() => {
              setError('');
              load().catch((caught: unknown) => {
                setError(errorText(caught));
              });
            }}
          />
        )}
      </Screen>
    );
  }
  if (profile === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Profil' }} />
        <EmptyState icon="community">Dieses Profil ist nicht verfügbar.</EmptyState>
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
              setConfirmBlock(true);
            },
          },
        ]
      : REPORT_REASONS.map((reason) => ({
          label: reason,
          onPress: () => {
            setSheet({ targetType: 'user', targetId: profile.userId, reason });
          },
        }));
  const reporting = typeof sheet === 'object' ? sheet : null;

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: profile.username === '' ? 'Profil' : `@${profile.username}`,
          ...PLAIN_HEADER_TITLE,
          ...(relation.self
            ? {}
            : {
                headerRight: () => (
                  <IconButton
                    ref={menuButton}
                    icon="more"
                    label="Weitere Aktionen: Melden, Blockieren"
                    onPress={() => {
                      setSheet('menu');
                    }}
                  />
                ),
              }),
        }}
      />
      <Card>
        <View style={styles.head}>
          <Avatar name={profile.displayName} size={72} />
          <View style={styles.headText}>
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
      </Card>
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
            ref={followButton}
            label={followLabel}
            variant={relation.following === 'none' ? 'primary' : 'secondary'}
            stretch
            busy={busy}
            onPress={() => {
              // Wieder folgen geht dann nur mit neuer Zustimmung.
              if (relation.following === 'accepted' && profile.privacy !== 'public') {
                setConfirmUnfollow(true);
                return;
              }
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
      {confirmUnfollow && (
        <ConfirmPanel
          text={`${profile.displayName} nicht mehr folgen? Um wieder zu folgen, braucht es eine neue Anfrage, die ${profile.displayName} bestätigt.`}
          confirmLabel="Nicht mehr folgen"
          cancelLabel="Behalten"
          onConfirm={() => {
            setConfirmUnfollow(false);
            run(() => network('DELETE', `/profiles/${profile.userId}/follow`));
          }}
          onCancel={() => {
            setConfirmUnfollow(false);
          }}
        />
      )}
      {confirmBlock && (
        <ConfirmPanel
          text={`${profile.displayName} blockieren? Ihr folgt euch dann nicht mehr und seht eure Inhalte gegenseitig nicht. Aufheben kannst du das unter „Blockiert“, das Folgen kommt dabei nicht zurück.`}
          confirmLabel="Blockieren"
          cancelLabel="Abbrechen"
          busy={busy}
          onConfirm={() => {
            setBusy(true);
            network('POST', `/profiles/${profile.userId}/block`)
              .then(() => {
                // Direkt aufgerufen gibt es kein Zurück, die Seite bliebe im Laden hängen.
                if (router.canGoBack()) router.back();
                else router.replace('/community');
              })
              .catch((caught: unknown) => {
                setError(errorText(caught));
                setBusy(false);
              });
          }}
          onCancel={() => {
            setConfirmBlock(false);
          }}
        />
      )}
      <LoadError message={error} />
      {notice !== '' && <Notice kind="success">{notice}</Notice>}

      <Section title="Workouts">
        {workouts.length === 0 ? (
          <EmptyState icon="history">Keine sichtbaren Workouts.</EmptyState>
        ) : (
          <CardList>
            {workouts.map((item) => (
              <View key={item.id}>
                <ListRow
                  role="link"
                  title={item.name}
                  meta={[
                    formatWhen(item.startedAt, now),
                    formatMinutes(item.startedAt, item.endedAt),
                    item.volumeKg > 0 ? formatKg(item.volumeKg) : '',
                  ]
                    .filter((part) => part !== '')
                    .join(' · ')}
                  trailing={
                    item.recordCount > 0 ? (
                      <Badge tone="record">
                        {countLabel(item.recordCount, 'Rekord', 'Rekorde')}
                      </Badge>
                    ) : undefined
                  }
                  onPress={() => {
                    router.push(`/community/workout/${item.id}`);
                  }}
                />
                {item.filtered !== undefined && item.visibility !== 'private' && (
                  <View style={styles.filtered}>
                    <FilterNotice />
                  </View>
                )}
              </View>
            ))}
          </CardList>
        )}
      </Section>
      <ActionSheet
        title={
          sheet === null
            ? null
            : sheet === 'menu'
              ? profile.displayName
              : sheet === 'report'
                ? 'Warum meldest du?'
                : 'Meldung'
        }
        actions={menu}
        onClose={() => {
          setSheet(null);
        }}
      >
        {reporting === null ? undefined : (
          <ReportForm
            target={reporting}
            onClose={() => {
              setSheet(null);
            }}
          />
        )}
      </ActionSheet>
    </Screen>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.number}>{formatNumber(value, 0)}</Text>
      <Label>{label}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  headText: { flex: 1, gap: space[1] },
  numbers: {
    flexDirection: 'row',
    paddingTop: space[3],
    borderTopWidth: stroke.thin,
    borderTopColor: color.divider,
  },
  count: { flex: 1, alignItems: 'center', gap: space[1] },
  number: { ...type.dataLarge, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  filtered: { paddingHorizontal: space[4], paddingBottom: space[3] },
});
