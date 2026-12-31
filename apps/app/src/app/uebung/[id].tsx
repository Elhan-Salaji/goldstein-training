/**
 * Übungsdetail nach dem Entwurf „Übung (final)“: Reiter Fortschritt, Verlauf
 * und Anleitung, unten „Zu Routine hinzufügen“. Bei wger-Übungen steht die
 * Namensnennung (CC-BY-SA) in der Anleitung.
 */
import type { ExerciseDetail, ExerciseStats, RoutineSummary, StatRange } from '@gt/contracts';
import { type Href, Link, router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseThumb } from '../../exercises/ExerciseSearch.tsx';
import {
  chartDescription,
  chartMetric,
  chartPoints,
  formatDayMonth,
  recordTiles,
} from '../../exercises/progress.ts';
import { api, API_URL, errorText, network } from '../../lib/api.ts';
import { httpsUrl } from '../../lib/links.ts';
import { formatNumber } from '../../lib/format.ts';
import { metricsByType } from '../../lib/master-data.ts';
import { formatRecordValue, RECORD_LABELS } from '../../lib/records.ts';
import { appendToRoutine } from '../../routines/edit.ts';
import { Card, CardList, ListRow, StatTile, StatTiles } from '../../ui/Card.tsx';
import { Body, Button, Chip, Label, Loading, Section, SectionTitle } from '../../ui/components.tsx';
import { ActionSheet } from '../../ui/ActionSheet.tsx';
import { IconButton, Tabs } from '../../ui/controls.tsx';
import { useReturnFocus } from '../../ui/a11y.ts';
import { ConfirmPanel, EmptyState, LoadError, Notice } from '../../ui/feedback.tsx';
import { LineChart } from '../../ui/LineChart.tsx';
import { ScreenHeader } from '../../ui/ScreenHeader.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { color, layout, radius, size, space, stroke, type } from '../../ui/theme.ts';
import { formatPrevious, type MetricsByType } from '../../workout/draft.ts';

type Tab = 'progress' | 'history' | 'guide';
const TABS: { value: Tab; label: string }[] = [
  { value: 'progress', label: 'Fortschritt' },
  { value: 'history', label: 'Verlauf' },
  { value: 'guide', label: 'Anleitung' },
];
const RANGES: [StatRange, string][] = [
  ['1m', '1 M'],
  ['3m', '3 M'],
  ['1y', '1 J'],
];

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [exercise, setExercise] = useState<ExerciseDetail | null>(null);
  const [stats, setStats] = useState<ExerciseStats | null>(null);
  const [byType, setByType] = useState<MetricsByType>({});
  const [range, setRange] = useState<StatRange>('3m');
  const [tab, setTab] = useState<Tab>('progress');
  const [error, setError] = useState('');
  // Ladefehler getrennt von Fehlern einer Aktion: Nur sie lassen sich neu versuchen.
  const [loadError, setLoadError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const optionsButton = useReturnFocus(confirmDelete);

  // Bei jedem Fokus neu laden, z. B. nach dem Bearbeiten einer eigenen Übung (#143).
  useFocusEffect(
    useCallback(() => {
      setLoadError('');
      Promise.all([api<ExerciseDetail>('GET', `/exercises/${id}`), metricsByType()])
        .then(([detail, types]) => {
          setExercise(detail);
          setByType(types);
        })
        .catch((caught: unknown) => {
          setLoadError(errorText(caught));
        });
      // `attempt` lädt nach „Erneut versuchen“ noch einmal.
    }, [id, attempt]),
  );

  useEffect(() => {
    // Späte Antworten für einen anderen Zeitraum verwerfen (#165).
    let current = true;
    setStatsError('');
    api<ExerciseStats>('GET', `/stats/exercises/${id}?range=${range}`)
      .then((loaded) => {
        if (current) setStats(loaded);
      })
      .catch((caught: unknown) => {
        if (current) setStatsError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [id, range, attempt]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/uebungen');
  };

  const retry = () => {
    setAttempt((count) => count + 1);
  };

  if (exercise === null) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScreenHeader title="Übung" onBack={back} />
        {loadError === '' ? (
          <Loading />
        ) : (
          <View style={styles.main}>
            <View style={styles.column}>
              <LoadError message={loadError} onRetry={retry} />
            </View>
          </View>
        )}
      </View>
    );
  }

  const subtitle = [
    ...exercise.primaryMuscles.map((muscle) => muscle.name),
    ...exercise.equipment.map((item) => item.name),
  ].join(' · ');

  /** Sofort umschalten, bei einem Fehler zurück. Favoriten gehen nur mit Netz. */
  const toggleFavorite = () => {
    const next = !exercise.favorite;
    setExercise({ ...exercise, favorite: next });
    setError('');
    network(next ? 'PUT' : 'DELETE', `/exercises/${exercise.id}/favorite`).catch(
      (caught: unknown) => {
        setExercise({ ...exercise, favorite: !next });
        setError(errorText(caught));
      },
    );
  };

  const remove = () => {
    setDeleting(true);
    setError('');
    api('DELETE', `/exercises/${exercise.id}`)
      .then(() => {
        router.replace('/uebungen');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        setDeleting(false);
      });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, title: exercise.name }} />
      <ScreenHeader
        title={exercise.name}
        subtitle={subtitle}
        leading={<ExerciseThumb path={exercise.thumbnail} />}
        onBack={back}
        action={
          <>
            <IconButton
              icon="star"
              label={exercise.favorite ? 'Aus den Favoriten entfernen' : 'Als Favorit markieren'}
              toggled={exercise.favorite}
              onPress={toggleFavorite}
            />
            {exercise.own && (
              <IconButton
                ref={optionsButton}
                icon="more"
                label="Optionen für die Übung"
                onPress={() => {
                  setMenu(true);
                }}
              />
            )}
          </>
        }
      />
      <ActionSheet
        title={menu ? exercise.name : null}
        actions={[
          {
            label: 'Bearbeiten',
            onPress: () => {
              router.push(`/uebung/bearbeiten/${exercise.id}`);
            },
          },
          {
            label: 'Löschen',
            danger: true,
            onPress: () => {
              setConfirmDelete(true);
            },
          },
        ]}
        onClose={() => {
          setMenu(false);
        }}
      />
      {confirmDelete && (
        <View style={styles.confirm}>
          <ConfirmPanel
            text={`„${exercise.name}“ löschen? Deine Workouts mit dieser Übung bleiben erhalten.`}
            confirmLabel="Übung löschen"
            cancelLabel="Behalten"
            busy={deleting}
            onConfirm={remove}
            onCancel={() => {
              setConfirmDelete(false);
            }}
          />
        </View>
      )}
      <Tabs label="Ansicht" tabs={TABS} value={tab} onChange={setTab} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        role="tabpanel"
        style={styles.flex}
        contentContainerStyle={styles.main}
      >
        <View style={styles.column}>
          <LoadError message={loadError || statsError} onRetry={retry} />
          <LoadError message={error} />
          {tab === 'progress' && (
            <ProgressTab
              stats={stats}
              failed={statsError !== ''}
              range={range}
              onRange={setRange}
              onHistory={() => {
                setTab('history');
              }}
              byType={byType}
            />
          )}
          {tab === 'history' && (
            <HistoryTab stats={stats} failed={statsError !== ''} byType={byType} />
          )}
          {tab === 'guide' && <GuideTab exercise={exercise} />}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: space[4] + insets.bottom }]}>
        <View style={styles.footerColumn}>
          {notice !== '' && <Notice kind="success">{notice}</Notice>}
          <Button
            label="Zu Routine hinzufügen"
            stretch
            onPress={() => {
              setNotice('');
              setPicking(true);
            }}
          />
        </View>
      </View>
      <RoutinePicker
        visible={picking}
        onClose={() => {
          setPicking(false);
        }}
        onPick={(routine) => {
          setPicking(false);
          setError('');
          appendToRoutine(routine.id, exercise.id)
            .then(() => {
              setNotice(`Zu „${routine.name}“ hinzugefügt.`);
            })
            .catch((caught: unknown) => {
              setError(errorText(caught));
            });
        }}
      />
    </View>
  );
}

function ProgressTab({
  stats,
  failed,
  range,
  onRange,
  onHistory,
  byType,
}: {
  stats: ExerciseStats | null;
  /** Neben der Fehlermeldung dreht sich nichts. */
  failed: boolean;
  range: StatRange;
  onRange: (range: StatRange) => void;
  onHistory: () => void;
  byType: MetricsByType;
}) {
  if (stats === null) return failed ? null : <Loading />;
  const tiles = recordTiles(stats);
  const metric = chartMetric(stats.exerciseType);
  const points = metric === null ? [] : chartPoints(stats.series, metric, range === '1m');
  const last = stats.sessions[0];
  const metrics = byType[stats.exerciseType] ?? [];

  if (stats.sessions.length === 0 && tiles.length === 0) {
    return (
      <EmptyState icon="trophy">
        Du hast diese Übung noch nicht trainiert. Rekorde und Verlauf erscheinen nach dem ersten
        Workout.
      </EmptyState>
    );
  }

  return (
    <>
      {tiles.length > 0 && (
        <View style={styles.group}>
          <SectionTitle>Persönliche Rekorde</SectionTitle>
          <StatTiles>
            {tiles.map((tile) => (
              <StatTile
                key={tile.type}
                label={RECORD_LABELS[tile.type]}
                {...(tile.type === 'most_reps' ? { shortLabel: 'Meiste Wdh.' } : {})}
                value={formatRecordValue(tile.type, tile.value)}
                comparison={`${formatDayMonth(tile.day)}${tile.fresh ? ' · neu' : ''}`}
              />
            ))}
          </StatTiles>
        </View>
      )}
      {metric !== null && (
        <Section
          title={metric.title}
          action={
            <View role="radiogroup" aria-label="Zeitraum" style={styles.ranges}>
              {RANGES.map(([key, label]) => (
                <Chip
                  key={key}
                  single
                  check={false}
                  label={label}
                  accessibilityLabel={`Zeitraum ${label}`}
                  selected={range === key}
                  onPress={() => {
                    onRange(key);
                  }}
                />
              ))}
            </View>
          }
        >
          <Card>
            {points.length === 0 ? (
              <Body muted>In diesem Zeitraum gibt es keine Werte.</Body>
            ) : (
              <LineChart
                points={points}
                description={chartDescription(metric, points)}
                format={(value) => formatNumber(value, 0)}
              />
            )}
          </Card>
        </Section>
      )}
      {last !== undefined && (
        <Section title="Letzte Einheit">
          <Card>
            <View style={styles.sessionRow}>
              <Text style={styles.strong}>{formatDayMonth(last.date)}</Text>
              <Text style={[styles.meta, styles.sessionSets]}>
                {last.sets.map((set) => formatPrevious(metrics, set.metrics)).join(' · ')}
              </Text>
            </View>
            <Button
              label="Ganzen Übungsverlauf zeigen ›"
              accessibilityLabel="Ganzen Übungsverlauf zeigen"
              variant="quiet"
              onPress={onHistory}
            />
          </Card>
        </Section>
      )}
    </>
  );
}

function HistoryTab({
  stats,
  failed,
  byType,
}: {
  stats: ExerciseStats | null;
  failed: boolean;
  byType: MetricsByType;
}) {
  if (stats === null) return failed ? null : <Loading />;
  if (stats.sessions.length === 0) {
    return <EmptyState icon="history">Noch keine Einheiten mit dieser Übung.</EmptyState>;
  }
  const metrics = byType[stats.exerciseType] ?? [];
  return (
    <>
      <CardList>
        {stats.sessions.map((session) => (
          <View key={session.workoutId} style={styles.historyRow}>
            <Text style={styles.strong}>{formatDayMonth(session.date)}</Text>
            {session.sets.map((set, index) => (
              <Text key={index} style={styles.meta}>
                {set.setType === 'warmup'
                  ? 'A'
                  : String(
                      session.sets.slice(0, index + 1).filter((entry) => entry.setType !== 'warmup')
                        .length,
                    )}
                {'  '}
                {formatPrevious(metrics, set.metrics)}
              </Text>
            ))}
          </View>
        ))}
      </CardList>
      <Text style={styles.small}>Die letzten zehn Einheiten.</Text>
    </>
  );
}

function GuideTab({ exercise }: { exercise: ExerciseDetail }) {
  const image = exercise.images.find((entry) => entry.main) ?? exercise.images[0];
  const licenseUrl = httpsUrl(exercise.license?.url);
  return (
    <>
      {image !== undefined && (
        <Image
          source={{ uri: `${API_URL}${image.full}` }}
          alt={`Bild zu ${exercise.name}`}
          style={[styles.image, { aspectRatio: image.width / Math.max(1, image.height) }]}
          resizeMode="contain"
        />
      )}
      {exercise.instructions === '' ? (
        <Body muted>Für diese Übung gibt es noch keine Anleitung.</Body>
      ) : (
        <Body>{exercise.instructions}</Body>
      )}
      {(exercise.primaryMuscles.length > 0 || exercise.secondaryMuscles.length > 0) && (
        <View style={styles.block}>
          <Label>Muskeln</Label>
          {exercise.primaryMuscles.length > 0 && (
            <Body>
              {exercise.primaryMuscles.length === 1 ? 'Hauptmuskel' : 'Hauptmuskeln'}:{' '}
              {exercise.primaryMuscles.map((muscle) => muscle.name).join(', ')}
            </Body>
          )}
          {exercise.secondaryMuscles.length > 0 && (
            <Body muted>
              {exercise.secondaryMuscles.length === 1 ? 'Hilfsmuskel' : 'Hilfsmuskeln'}:{' '}
              {exercise.secondaryMuscles.map((muscle) => muscle.name).join(', ')}
            </Body>
          )}
        </View>
      )}
      {exercise.license !== null && (
        <View style={styles.block}>
          <Label>Quelle</Label>
          <Text style={styles.small}>
            Text: {exercise.license.author ?? 'wger-Community'},{' '}
            {exercise.license.name ?? 'CC-BY-SA 4.0'}
            {exercise.modified ? ', bearbeitet' : ''}
          </Text>
          {image !== undefined && image.license.author !== null && (
            <Text style={styles.small}>
              Bild: {image.license.author}, {image.license.name ?? ''}
            </Text>
          )}
          {licenseUrl !== null && (
            <Link href={licenseUrl as Href} asChild>
              {/* Bei asChild reicht Link `target` nicht an das <a> weiter, RNW nimmt `hrefAttrs`. */}
              <Pressable
                style={styles.linkTarget}
                {...({ hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)}
              >
                <Text style={styles.link}>Lizenz ansehen</Text>
              </Pressable>
            </Link>
          )}
        </View>
      )}
    </>
  );
}

function RoutinePicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (routine: RoutineSummary) => void;
}) {
  const [list, setList] = useState<RoutineSummary[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api<RoutineSummary[]>('GET', '/routines')
      .then(setList)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);
  useEffect(() => {
    if (visible) load();
  }, [visible, load]);
  return (
    <Sheet visible={visible} title="Zu welcher Routine?" animation="fade" onClose={onClose}>
      <LoadError message={error} onRetry={load} />
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Du hast noch keine Routine.</Body>
      ) : (
        <ScrollView style={styles.picks}>
          {list.map((routine, index) => (
            <Fragment key={routine.id}>
              {index > 0 && <View style={styles.pickDivider} />}
              <ListRow
                title={routine.name}
                meta={`${String(routine.exerciseCount)} Übungen`}
                onPress={() => {
                  onPick(routine);
                }}
              />
            </Fragment>
          ))}
        </ScrollView>
      )}
      <Button label="Abbrechen" variant="secondary" stretch compact onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  flex: { flex: 1 },
  confirm: {
    width: '100%',
    maxWidth: layout.appColumnForm,
    alignSelf: 'center',
    paddingHorizontal: space[4],
    paddingBottom: space[3],
  },
  meta: { ...type.bodySmall, color: color.textMuted },
  small: { ...type.caption, color: color.textMuted },
  strong: { ...type.bodySmallStrong, color: color.textPrimary },
  link: { ...type.bodySmallStrong, color: color.accent, textDecorationLine: 'underline' },
  linkTarget: { minHeight: size.target, justifyContent: 'center', alignSelf: 'flex-start' },
  main: { padding: space[4], alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.appColumnForm, gap: space[4] },
  group: { gap: space[2] },
  block: { gap: space[1] },
  ranges: { flexDirection: 'row', gap: space[2] },
  sessionRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  sessionSets: { flex: 1, textAlign: 'right' },
  historyRow: { paddingVertical: space[3], paddingHorizontal: space[4], gap: space[1] },
  image: { width: '100%', backgroundColor: color.imageBackdrop, borderRadius: radius.sm },
  footer: {
    paddingTop: space[3],
    paddingHorizontal: space[4],
    backgroundColor: color.surface1,
    borderTopWidth: stroke.thin,
    borderTopColor: color.borderSubtle,
    alignItems: 'center',
  },
  footerColumn: { width: '100%', maxWidth: layout.appColumnForm, gap: space[2] },
  picks: { flexGrow: 0 },
  pickDivider: { height: stroke.thin, backgroundColor: color.dividerRaised },
});
