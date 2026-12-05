/**
 * Übungsdetail nach dem Entwurf „Übung (final)“: Reiter Fortschritt, Verlauf
 * und Anleitung, unten „Zu Routine hinzufügen“. Bei wger-Übungen steht die
 * Namensnennung (CC-BY-SA) in der Anleitung.
 */
import type { ExerciseDetail, ExerciseStats, RoutineSummary, StatRange } from '@gt/contracts';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { formatNumber } from '../../lib/format.ts';
import { metricsByType } from '../../lib/master-data.ts';
import { formatRecordValue, RECORD_LABELS } from '../../lib/records.ts';
import { appendToRoutine } from '../../routines/edit.ts';
import {
  Body,
  Button,
  colors,
  corner,
  ErrorText,
  Label,
  Loading,
  SectionTitle,
} from '../../ui/components.tsx';
import { ActionSheet } from '../../ui/ActionSheet.tsx';
import { Icon } from '../../ui/icons.tsx';
import { LineChart } from '../../ui/LineChart.tsx';
import { formatPrevious, type MetricsByType } from '../../workout/draft.ts';

type Tab = 'progress' | 'history' | 'guide';
const TABS: [Tab, string][] = [
  ['progress', 'Fortschritt'],
  ['history', 'Verlauf'],
  ['guide', 'Anleitung'],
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
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Bei jedem Fokus neu laden, z. B. nach dem Bearbeiten einer eigenen Übung (#143).
  useFocusEffect(
    useCallback(() => {
      Promise.all([api<ExerciseDetail>('GET', `/exercises/${id}`), metricsByType()])
        .then(([detail, types]) => {
          setExercise(detail);
          setByType(types);
        })
        .catch((caught: unknown) => {
          setError(errorText(caught));
        });
    }, [id]),
  );

  useEffect(() => {
    // Späte Antworten für einen anderen Zeitraum verwerfen (#165).
    let current = true;
    api<ExerciseStats>('GET', `/stats/exercises/${id}?range=${range}`)
      .then((loaded) => {
        if (current) setStats(loaded);
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [id, range]);

  if (exercise === null) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        {error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}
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

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, title: exercise.name }} />
      <View style={styles.header}>
        <Pressable
          role="button"
          aria-label="Zurück"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/uebungen');
          }}
          style={styles.iconButton}
        >
          <Icon name="back" color={colors.text} />
        </Pressable>
        <ExerciseThumb path={exercise.thumbnail} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text role="heading" aria-level={1} style={styles.title}>
            {exercise.name}
          </Text>
          {subtitle !== '' && <Text style={styles.meta}>{subtitle}</Text>}
        </View>
        <Pressable
          role="button"
          aria-label={exercise.favorite ? 'Aus den Favoriten entfernen' : 'Als Favorit markieren'}
          aria-pressed={exercise.favorite}
          onPress={toggleFavorite}
          style={styles.iconButton}
        >
          <Icon
            name="star"
            color={exercise.favorite ? colors.accent : colors.muted}
            filled={exercise.favorite}
          />
        </Pressable>
        {exercise.own && (
          <Pressable
            role="button"
            aria-label="Optionen für die Übung"
            onPress={() => {
              setMenu(true);
            }}
            style={styles.iconButton}
          >
            <Icon name="more" color={colors.text} />
          </Pressable>
        )}
      </View>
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
      <ActionSheet
        title={
          confirmDelete
            ? `„${exercise.name}“ löschen? Deine Workouts mit dieser Übung bleiben erhalten.`
            : null
        }
        actions={[
          {
            label: 'Übung löschen',
            danger: true,
            onPress: () => {
              api('DELETE', `/exercises/${exercise.id}`)
                .then(() => {
                  router.replace('/uebungen');
                })
                .catch((caught: unknown) => {
                  setError(errorText(caught));
                });
            },
          },
        ]}
        onClose={() => {
          setConfirmDelete(false);
        }}
      />
      <View role="tablist" style={styles.tabs}>
        {TABS.map(([key, label]) => (
          <Pressable
            key={key}
            role="tab"
            aria-selected={tab === key}
            onPress={() => {
              setTab(key);
            }}
            style={[styles.tab, tab === key && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        role="tabpanel"
        style={{ flex: 1 }}
        contentContainerStyle={styles.main}
      >
        <View style={styles.column}>
          <ErrorText>{error}</ErrorText>
          {tab === 'progress' && (
            <ProgressTab
              stats={stats}
              range={range}
              onRange={setRange}
              onHistory={() => {
                setTab('history');
              }}
              byType={byType}
            />
          )}
          {tab === 'history' && <HistoryTab stats={stats} byType={byType} />}
          {tab === 'guide' && <GuideTab exercise={exercise} />}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.column}>
          {notice !== '' && <Body muted>{notice}</Body>}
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
  range,
  onRange,
  onHistory,
  byType,
}: {
  stats: ExerciseStats | null;
  range: StatRange;
  onRange: (range: StatRange) => void;
  onHistory: () => void;
  byType: MetricsByType;
}) {
  if (stats === null) return <Loading />;
  const tiles = recordTiles(stats);
  const metric = chartMetric(stats.exerciseType);
  const points = metric === null ? [] : chartPoints(stats.series, metric, range === '1m');
  const last = stats.sessions[0];
  const metrics = byType[stats.exerciseType] ?? [];

  if (stats.sessions.length === 0 && tiles.length === 0) {
    return (
      <Body muted>
        Du hast diese Übung noch nicht trainiert. Rekorde und Verlauf erscheinen nach dem ersten
        Workout.
      </Body>
    );
  }

  return (
    <>
      {tiles.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Persönliche Rekorde</SectionTitle>
          <View style={styles.tiles}>
            {tiles.map((tile) => (
              <View key={tile.type} style={styles.tile}>
                <Label>{RECORD_LABELS[tile.type]}</Label>
                <Text style={[styles.tileValue, tile.fresh && { color: colors.accent }]}>
                  {formatRecordValue(tile.type, tile.value)}
                </Text>
                <Text style={styles.small}>
                  {formatDayMonth(tile.day)}
                  {tile.fresh ? ' · neu' : ''}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {metric !== null && (
        <View style={{ gap: 10 }}>
          <View style={styles.spread}>
            <SectionTitle>{metric.title}</SectionTitle>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {RANGES.map(([key, label]) => (
                <Pressable
                  key={key}
                  role="radio"
                  aria-checked={range === key}
                  aria-label={`Zeitraum ${label}`}
                  onPress={() => {
                    onRange(key);
                  }}
                  style={[styles.range, range === key && styles.rangeActive]}
                >
                  <Text style={[styles.rangeText, range === key && styles.rangeTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          {points.length === 0 ? (
            <Body muted>In diesem Zeitraum gibt es keine Werte.</Body>
          ) : (
            <LineChart
              points={points}
              description={chartDescription(metric, points)}
              format={(value) => formatNumber(value, 0)}
            />
          )}
        </View>
      )}
      {last !== undefined && (
        <View style={{ gap: 6 }}>
          <SectionTitle>Letzte Einheit</SectionTitle>
          <View style={styles.sessionRow}>
            <Text style={styles.body}>{formatDayMonth(last.date)}</Text>
            <Text style={[styles.meta, { flex: 1, textAlign: 'right' }]}>
              {last.sets.map((set) => formatPrevious(metrics, set.metrics)).join(' · ')}
            </Text>
          </View>
          <Pressable role="button" onPress={onHistory}>
            <Text style={styles.link}>Alle Einheiten im Reiter Verlauf</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

function HistoryTab({ stats, byType }: { stats: ExerciseStats | null; byType: MetricsByType }) {
  if (stats === null) return <Loading />;
  if (stats.sessions.length === 0) return <Body muted>Noch keine Einheiten mit dieser Übung.</Body>;
  const metrics = byType[stats.exerciseType] ?? [];
  return (
    <View>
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
      <Text style={styles.small}>Die letzten zehn Einheiten.</Text>
    </View>
  );
}

function GuideTab({ exercise }: { exercise: ExerciseDetail }) {
  const image = exercise.images.find((entry) => entry.main) ?? exercise.images[0];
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
        <View style={{ gap: 4 }}>
          <Label>Muskeln</Label>
          {exercise.primaryMuscles.length > 0 && (
            <Body>Primär: {exercise.primaryMuscles.map((muscle) => muscle.name).join(', ')}</Body>
          )}
          {exercise.secondaryMuscles.length > 0 && (
            <Body muted>
              Sekundär: {exercise.secondaryMuscles.map((muscle) => muscle.name).join(', ')}
            </Body>
          )}
        </View>
      )}
      {exercise.license !== null && (
        <View style={{ gap: 4 }}>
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
          {exercise.license.url !== null && (
            <Pressable
              role="link"
              onPress={() => {
                if (exercise.license?.url) void Linking.openURL(exercise.license.url);
              }}
            >
              <Text style={styles.link}>Lizenz ansehen</Text>
            </Pressable>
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
  useEffect(() => {
    if (!visible) return;
    api<RoutineSummary[]>('GET', '/routines')
      .then(setList)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <SectionTitle>Zu welcher Routine?</SectionTitle>
          <ErrorText>{error}</ErrorText>
          {list === null ? (
            error === '' && <Loading />
          ) : list.length === 0 ? (
            <Body muted>Du hast noch keine Routine.</Body>
          ) : (
            list.map((routine) => (
              <Pressable
                key={routine.id}
                role="button"
                onPress={() => {
                  onPick(routine);
                }}
                style={styles.pickRow}
              >
                <Text style={styles.strong}>{routine.name}</Text>
                <Text style={styles.meta}>{routine.exerciseCount} Übungen</Text>
              </Pressable>
            ))
          )}
          <Button label="Abbrechen" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    paddingHorizontal: 16,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', textTransform: 'uppercase' },
  meta: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
  strong: { color: colors.text, fontSize: 15, fontWeight: '700' },
  link: { color: colors.accent, fontSize: 13, paddingVertical: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.surface },
  tab: {
    flex: 1,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: colors.accent },
  tabText: { color: colors.muted, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
  tabTextActive: { color: colors.accent },
  main: { padding: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 640, gap: 18 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { backgroundColor: colors.surface, padding: 12, gap: 4, flexGrow: 1, flexBasis: '45%' },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: '700' },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  range: {
    borderWidth: 1,
    borderColor: '#747474',
    borderRadius: corner.pill,
    height: 30,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  rangeActive: { borderColor: colors.accent },
  rangeText: { color: colors.muted, fontSize: 12 },
  rangeTextActive: { color: colors.accent },
  sessionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  historyRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 2,
  },
  image: { width: '100%', backgroundColor: colors.text },
  footer: {
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.surface,
    alignItems: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    padding: 16,
    alignItems: 'center',
  },
  sheet: { backgroundColor: colors.background, padding: 16, gap: 12, width: '100%', maxWidth: 480 },
  pickRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.surface, gap: 2 },
});
