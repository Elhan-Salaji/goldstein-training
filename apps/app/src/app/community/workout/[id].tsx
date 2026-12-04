/**
 * Workout in der Community (Entwurf „Workout mit Likes und Kommentaren“):
 * Person, Kennzahlen, Übungen mit Sätzen (Rekordsätze in Gold), Like,
 * Kommentare. Eigene Workouts: Sichtbarkeit ändern. Fremde: melden.
 */
import type { Comment, CommunityWorkout, Visibility } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../../community/Avatar.tsx';
import { REPORT_REASONS, VISIBILITY_OPTIONS, VISIBILITY_SHORT } from '../../../community/format.ts';
import { LikeButton } from '../../../community/LikeButton.tsx';
import { ApiError, errorText, network } from '../../../lib/api.ts';
import {
  countLabel,
  formatKg,
  formatMinutes,
  formatNumber,
  formatWhen,
} from '../../../lib/format.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { useSession } from '../../../lib/session.tsx';
import { ActionSheet, type SheetAction } from '../../../ui/ActionSheet.tsx';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Field,
  Label,
  Loading,
  Screen,
} from '../../../ui/components.tsx';
import { Icon } from '../../../ui/icons.tsx';
import { formatPrevious, type MetricsByType } from '../../../workout/draft.ts';

type Sheet =
  | { kind: 'menu' }
  | { kind: 'visibility' }
  | { kind: 'report'; targetType: 'workout' | 'comment'; targetId: string }
  | null;

const SHOWN_EXERCISES = 3;

/** Text unter dem Herz: „Gefällt dir und 11 anderen“. */
function likeText(liked: boolean, likes: number): string {
  if (liked)
    return likes > 1 ? `Gefällt dir und ${formatNumber(likes - 1, 0)} anderen` : 'Gefällt dir';
  return likes === 0 ? 'Gefällt mir' : `Gefällt ${countLabel(likes, 'Person', 'Personen')}`;
}

export default function CommunityWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useSession();
  const [workout, setWorkout] = useState<CommunityWorkout | null | undefined>(undefined);
  const [comments, setComments] = useState<Comment[]>([]);
  const [byType, setByType] = useState<MetricsByType>({});
  const [draft, setDraft] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [allExercises, setAllExercises] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [now] = useState(() => new Date());

  const loadComments = useCallback(async () => {
    setComments(await network<Comment[]>('GET', `/workouts/${id}/comments`));
  }, [id]);

  useEffect(() => {
    Promise.all([
      network<CommunityWorkout>('GET', `/community/workouts/${id}`),
      metricsByType(),
      loadComments(),
    ])
      .then(([found, types]) => {
        setWorkout(found);
        setByType(types);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status === 404) setWorkout(null);
        else setError(errorText(caught));
      });
  }, [id, loadComments]);

  if (workout === undefined) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }
  if (workout === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Workout' }} />
        <Body muted>Dieses Workout ist nicht (mehr) sichtbar.</Body>
      </Screen>
    );
  }

  const own = workout.author.userId === me?.id;
  const recordSets = new Set(
    workout.records.flatMap((record) => (record.setId === null ? [] : [record.setId])),
  );
  const exercises = allExercises ? workout.exercises : workout.exercises.slice(0, SHOWN_EXERCISES);

  const send = () => {
    if (draft.trim() === '') return;
    setBusy(true);
    setError('');
    network<Comment>('POST', `/workouts/${id}/comments`, { body: draft })
      .then(async () => {
        setDraft('');
        await loadComments();
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const report = (targetType: 'workout' | 'comment', targetId: string, reason: string) => {
    setError('');
    network('POST', '/reports', { targetType, targetId, reason })
      .then(() => {
        setNotice('Danke. Ein Admin sieht sich die Meldung an.');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  const setVisibility = (visibility: Visibility) => {
    setError('');
    network<{ visibility: Visibility }>('PUT', `/workouts/${id}/visibility`, { visibility })
      .then(() => {
        setWorkout({ ...workout, visibility });
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  const removeComment = (commentId: string) => {
    setError('');
    network('DELETE', `/comments/${commentId}`)
      .then(loadComments)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  const sheetActions = (): SheetAction[] => {
    if (sheet === null) return [];
    if (sheet.kind === 'menu') {
      return own
        ? [{ label: 'Sichtbarkeit ändern', onPress: () => setSheet({ kind: 'visibility' }) }]
        : [
            {
              label: 'Workout melden',
              onPress: () =>
                setSheet({ kind: 'report', targetType: 'workout', targetId: workout.id }),
            },
          ];
    }
    if (sheet.kind === 'visibility') {
      return VISIBILITY_OPTIONS.map((option) => ({
        label: option.label,
        selected: workout.visibility === option.value,
        onPress: () => {
          setVisibility(option.value);
        },
      }));
    }
    return REPORT_REASONS.map((reason) => ({
      label: reason,
      onPress: () => {
        report(sheet.targetType, sheet.targetId, reason);
      },
    }));
  };
  const sheetTitle =
    sheet === null
      ? null
      : sheet.kind === 'menu'
        ? workout.name
        : sheet.kind === 'visibility'
          ? 'Wer sieht dieses Workout?'
          : 'Warum meldest du?';

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Workout',
          headerRight: () => (
            <Pressable
              role="button"
              aria-label={own ? 'Weitere Aktionen: Sichtbarkeit' : 'Weitere Aktionen: Melden'}
              onPress={() => {
                setSheet({ kind: 'menu' });
              }}
              style={styles.icon}
            >
              <Icon name="more" color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <Pressable
        role="link"
        aria-label={`Profil von ${workout.author.displayName}`}
        onPress={() => {
          router.push(`/community/person/${workout.author.userId}`);
        }}
        style={styles.author}
      >
        <Avatar name={workout.author.displayName} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>{workout.author.displayName}</Text>
          <Text style={styles.meta}>
            {formatWhen(workout.startedAt, now)} · {VISIBILITY_SHORT[workout.visibility]}
          </Text>
        </View>
      </Pressable>
      <Text role="heading" aria-level={1} style={styles.title}>
        {workout.name}
      </Text>
      <View style={styles.tiles}>
        <Tile label="Dauer" value={formatMinutes(workout.startedAt, workout.endedAt) || '–'} />
        <Tile label="Volumen" value={formatKg(workout.volumeKg)} />
        <Tile
          label="Rekorde"
          value={formatNumber(workout.recordCount, 0)}
          accent={workout.recordCount > 0}
        />
      </View>

      <View>
        {exercises.map((exercise) => {
          const metrics = byType[exercise.exerciseType] ?? [];
          const done = exercise.sets.filter((set) => set.completed);
          return (
            <View key={exercise.id} style={styles.exercise}>
              <Text style={styles.strong}>{exercise.name === '' ? 'Übung' : exercise.name}</Text>
              <Text style={styles.meta}>
                {done.length === 0
                  ? 'Kein Satz abgehakt'
                  : `${countLabel(done.length, 'Satz', 'Sätze')}: `}
                {done.map((set, index) => (
                  <Text
                    key={set.id}
                    style={recordSets.has(set.id) ? { color: colors.accent } : undefined}
                  >
                    {index > 0 ? ' · ' : ''}
                    {formatPrevious(metrics, set.metrics)}
                  </Text>
                ))}
              </Text>
            </View>
          );
        })}
        {workout.exercises.length > SHOWN_EXERCISES && !allExercises && (
          <Pressable
            role="button"
            onPress={() => {
              setAllExercises(true);
            }}
            style={{ paddingVertical: 10 }}
          >
            <Text style={{ color: colors.accent, fontSize: 13 }}>
              +{workout.exercises.length - SHOWN_EXERCISES} weitere Übungen
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.likeRow}>
        <LikeButton
          workoutId={workout.id}
          liked={workout.likedByMe}
          likes={workout.likes}
          label={likeText}
          onError={setError}
        />
      </View>

      <View style={{ gap: 12 }}>
        <Text role="heading" aria-level={2} style={styles.section}>
          Kommentare · {comments.filter((comment) => !comment.hidden).length}
        </Text>
        {comments.map((comment) => (
          <View key={comment.id} style={styles.comment}>
            <Avatar name={comment.author.displayName} size={30} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.meta}>
                <Text style={styles.strongSmall}>{comment.author.displayName}</Text> ·{' '}
                {formatWhen(comment.createdAt, now)}
              </Text>
              <Text style={styles.body}>{comment.body}</Text>
              {comment.hidden && (
                <Text style={styles.meta}>Ausgeblendet. Nur du siehst diesen Kommentar.</Text>
              )}
              <View style={{ flexDirection: 'row', gap: 16 }}>
                {comment.canDelete && (
                  <Pressable
                    role="button"
                    aria-label={`Kommentar von ${comment.author.displayName} löschen`}
                    onPress={() => {
                      removeComment(comment.id);
                    }}
                    style={styles.smallAction}
                  >
                    <Text style={styles.smallActionText}>Löschen</Text>
                  </Pressable>
                )}
                {comment.author.userId !== me?.id && (
                  <Pressable
                    role="button"
                    aria-label={`Kommentar von ${comment.author.displayName} melden`}
                    onPress={() => {
                      setSheet({ kind: 'report', targetType: 'comment', targetId: comment.id });
                    }}
                    style={styles.smallAction}
                  >
                    <Text style={styles.smallActionText}>Melden</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        ))}
        <Field
          label="Kommentar"
          value={draft}
          onChangeText={setDraft}
          placeholder="Kommentar schreiben"
          maxLength={2000}
          multiline
        />
        <Button label="Senden" busy={busy} onPress={send} />
      </View>
      <ErrorText>{error}</ErrorText>
      {notice !== '' && <Body muted>{notice}</Body>}
      <ActionSheet
        title={sheetTitle}
        actions={sheetActions()}
        onClose={() => {
          setSheet(null);
        }}
      />
    </Screen>
  );
}

function Tile({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.tile}>
      <Label>{label}</Label>
      <Text style={[styles.tileValue, accent && { color: colors.accent }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700', textTransform: 'uppercase' },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  tileValue: { color: colors.text, fontSize: 17, fontWeight: '700' },
  exercise: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 2,
  },
  likeRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.surface,
  },
  section: { color: colors.text, fontSize: 14, fontWeight: '700', textTransform: 'uppercase' },
  comment: { flexDirection: 'row', gap: 10 },
  strong: { color: colors.text, fontSize: 14, fontWeight: '700' },
  strongSmall: { color: colors.text, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  body: { color: colors.text, fontSize: 14 },
  smallAction: { minHeight: 32, justifyContent: 'center' },
  smallActionText: { color: colors.muted, fontSize: 12 },
});
