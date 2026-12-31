/**
 * Workout in der Community (Entwurf „Workout mit Likes und Kommentaren“):
 * Person, Kennzahlen, Übungen mit Sätzen (Rekordsätze fett mit Pokal), Like,
 * Kommentare. Eigene Workouts: Sichtbarkeit ändern. Fremde: melden.
 */
import { PLAIN_HEADER_TITLE } from '../../../ui/header-title.tsx';
import {
  type Comment,
  type CommunityWorkout,
  REPORT_REASONS,
  type Visibility,
  type VisibilityResult,
} from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { Avatar } from '../../../community/Avatar.tsx';
import { FilterNotice } from '../../../community/FilterNotice.tsx';
import { VISIBILITY_OPTIONS, VISIBILITY_SHORT } from '../../../community/format.ts';
import { ReportForm, type ReportTarget } from '../../../community/ReportForm.tsx';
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
import { Card, CardList, ListRow, StatTile, StatTiles } from '../../../ui/Card.tsx';
import { Button, Field, Loading, Screen, Section } from '../../../ui/components.tsx';
import { SettledRows } from '../../../ui/SettledRows.tsx';
import { IconButton } from '../../../ui/controls.tsx';
import { moveFocus } from '../../../ui/a11y.ts';
import { ConfirmPanel, EmptyState, LoadError } from '../../../ui/feedback.tsx';
import { useConfirm } from '../../../ui/use-confirm.ts';
import { Icon } from '../../../ui/icons.tsx';
import { color, space, type } from '../../../ui/theme.ts';
import { longTextProps, longTextStyle } from '../../../ui/long-text.ts';
import { formatPrevious, type MetricsByType } from '../../../workout/draft.ts';

type Sheet =
  | { kind: 'menu' }
  | { kind: 'visibility' }
  | { kind: 'report'; targetType: 'workout' | 'comment'; targetId: string }
  | ({ kind: 'details' } & ReportTarget)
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
  const [error, setError] = useState('');
  const [now] = useState(() => new Date());
  const confirm = useConfirm((comment: Comment) => comment.id);
  const commentList = useRef<ViewInstance>(null);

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
    return <Screen>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }
  if (workout === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Workout' }} />
        <EmptyState icon="community">Dieses Workout ist nicht (mehr) sichtbar.</EmptyState>
      </Screen>
    );
  }

  const own = workout.author.userId === me?.id;
  const recordSets = new Set(
    workout.records.flatMap((record) => (record.setId === null ? [] : [record.setId])),
  );
  // Nur der Autor bekommt `filtered`; privat sieht es niemand sonst.
  const filtered = workout.visibility === 'private' ? undefined : workout.filtered;
  const hiddenHit = workout.exercises
    .slice(SHOWN_EXERCISES)
    .some((exercise) => filtered?.exerciseIds.includes(exercise.exerciseId));
  const expanded = allExercises || hiddenHit;
  const exercises = expanded ? workout.exercises : workout.exercises.slice(0, SHOWN_EXERCISES);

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

  const setVisibility = (visibility: Visibility) => {
    setError('');
    network<VisibilityResult>('PUT', `/workouts/${id}/visibility`, { visibility })
      .then((result) => {
        setWorkout({ ...workout, visibility, filtered: result.filtered });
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
        const { targetType, targetId } = sheet as ReportTarget;
        setSheet({ kind: 'details', targetType, targetId, reason });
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
          : sheet.kind === 'report'
            ? 'Warum meldest du?'
            : 'Meldung';

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Workout',
          ...PLAIN_HEADER_TITLE,
          headerRight: () => (
            <IconButton
              icon="more"
              label={own ? 'Weitere Aktionen: Sichtbarkeit' : 'Weitere Aktionen: Melden'}
              onPress={() => {
                setSheet({ kind: 'menu' });
              }}
            />
          ),
        }}
      />
      <CardList>
        <ListRow
          role="link"
          accessibilityLabel={`Profil von ${workout.author.displayName}`}
          title={workout.author.displayName}
          meta={`${formatWhen(workout.startedAt, now)} · ${VISIBILITY_SHORT[workout.visibility]}`}
          leading={<Avatar name={workout.author.displayName} size={36} />}
          onPress={() => {
            router.push(`/community/person/${workout.author.userId}`);
          }}
        />
      </CardList>
      <Text role="heading" aria-level={1} {...longTextProps} style={[styles.title, longTextStyle]}>
        {workout.name}
      </Text>
      {filtered?.title === true && <FilterNotice />}
      <StatTiles>
        <StatTile label="Dauer" value={formatMinutes(workout.startedAt, workout.endedAt) || '–'} />
        <StatTile label="Volumen" value={formatKg(workout.volumeKg)} />
        <StatTile label="Rekorde" value={formatNumber(workout.recordCount, 0)} />
      </StatTiles>

      <CardList>
        {exercises.map((exercise) => {
          const metrics = byType[exercise.exerciseType] ?? [];
          const done = exercise.sets.filter((set) => set.completed);
          const hasRecord = done.some((set) => recordSets.has(set.id));
          return (
            <View key={exercise.id} style={styles.exercise}>
              <View style={styles.exerciseName}>
                <Text style={styles.strong}>{exercise.name === '' ? 'Übung' : exercise.name}</Text>
                {hasRecord && (
                  <View role="img" aria-label="Rekord">
                    <Icon name="trophy" color={color.accent} size={16} />
                  </View>
                )}
              </View>
              <Text style={styles.meta}>
                {done.length === 0
                  ? 'Kein Satz abgehakt'
                  : `${countLabel(done.length, 'Satz', 'Sätze')}: `}
                {done.map((set, index) => (
                  <Text key={set.id} style={recordSets.has(set.id) ? styles.recordSet : undefined}>
                    {index > 0 ? ' · ' : ''}
                    {formatPrevious(metrics, set.metrics)}
                  </Text>
                ))}
              </Text>
              {filtered?.exerciseIds.includes(exercise.exerciseId) === true && <FilterNotice />}
            </View>
          );
        })}
        {workout.exercises.length > SHOWN_EXERCISES && !expanded && (
          <Button
            label={`+${String(workout.exercises.length - SHOWN_EXERCISES)} weitere Übungen`}
            variant="quiet"
            stretch
            onPress={() => {
              setAllExercises(true);
            }}
          />
        )}
      </CardList>

      <View style={styles.likeRow}>
        <LikeButton
          workoutId={workout.id}
          liked={workout.likedByMe}
          likes={workout.likes}
          label={likeText}
          onError={setError}
        />
      </View>

      <Section
        title={`Kommentare · ${String(comments.filter((comment) => !comment.hidden).length)}`}
      >
        {confirm.target !== null && (
          <ConfirmPanel
            key={confirm.round}
            text={`Kommentar von ${confirm.target.author.displayName} löschen? Das lässt sich nicht rückgängig machen.`}
            confirmLabel="Kommentar löschen"
            cancelLabel="Behalten"
            onConfirm={() => {
              if (confirm.target === null) return;
              const { id: commentId } = confirm.target;
              confirm.done();
              // Der Kommentar verschwindet: Fokus auf den Abschnitt.
              moveFocus(commentList.current);
              removeComment(commentId);
            }}
            onCancel={confirm.cancel}
          />
        )}
        <View ref={commentList} {...({ tabIndex: -1 } as object)} />
        <SettledRows count={comments.length}>
          {comments.length > 0 && (
            <CardList>
              {comments.map((comment) => (
                <View key={comment.id} style={styles.comment}>
                  <Avatar name={comment.author.displayName} size={30} />
                  <View style={styles.commentText}>
                    <Text style={styles.meta}>
                      <Text style={styles.strong}>{comment.author.displayName}</Text> ·{' '}
                      {formatWhen(comment.createdAt, now)}
                    </Text>
                    <Text style={styles.body}>{comment.body}</Text>
                    {comment.hidden && (
                      <Text style={styles.meta}>Ausgeblendet. Nur du siehst diesen Kommentar.</Text>
                    )}
                    <View style={styles.commentActions}>
                      {comment.canDelete && (
                        <Button
                          {...(confirm.isAsked(comment.id) ? { ref: confirm.trigger } : {})}
                          label="Löschen"
                          variant="quiet"
                          accessibilityLabel={`Kommentar von ${comment.author.displayName} löschen`}
                          onPress={() => {
                            confirm.ask(comment);
                          }}
                        />
                      )}
                      {comment.author.userId !== me?.id && (
                        <Button
                          label="Melden"
                          variant="quiet"
                          accessibilityLabel={`Kommentar von ${comment.author.displayName} melden`}
                          onPress={() => {
                            setSheet({
                              kind: 'report',
                              targetType: 'comment',
                              targetId: comment.id,
                            });
                          }}
                        />
                      )}
                    </View>
                  </View>
                </View>
              ))}
            </CardList>
          )}
        </SettledRows>
        <Card style={styles.reply}>
          <Field
            label="Kommentar"
            value={draft}
            onChangeText={setDraft}
            placeholder="Kommentar schreiben"
            maxLength={2000}
            multiline
          />
          <Button label="Senden" busy={busy} onPress={send} />
        </Card>
      </Section>
      <LoadError message={error} />
      <ActionSheet
        title={sheetTitle}
        actions={sheetActions()}
        onClose={() => {
          setSheet(null);
        }}
      >
        {sheet?.kind !== 'details' ? undefined : (
          <ReportForm
            target={{
              targetType: sheet.targetType,
              targetId: sheet.targetId,
              reason: sheet.reason,
            }}
            onClose={() => {
              setSheet(null);
            }}
          />
        )}
      </ActionSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.h1, color: color.textPrimary },
  exercise: { paddingVertical: space[3], paddingHorizontal: space[4], gap: space[1] },
  exerciseName: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  recordSet: { fontFamily: type.bodyStrong.fontFamily, color: color.textPrimary },
  likeRow: { flexDirection: 'row' },
  comment: {
    flexDirection: 'row',
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  },
  commentText: { flex: 1, gap: space[1] },
  commentActions: { flexDirection: 'row', gap: space[2] },
  reply: { gap: space[3] },
  strong: { ...type.bodySmallStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  body: { ...type.bodySmall, color: color.textSecondary },
});
