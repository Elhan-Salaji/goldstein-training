/**
 * Workout in der Community (Entwurf „Workout mit Likes und Kommentaren“):
 * Person, Kennzahlen, Übungen mit Sätzen (Rekordsätze fett mit Pokal), Like,
 * Kommentare. Eigene Workouts: Sichtbarkeit ändern. Fremde: melden.
 */
import { PLAIN_HEADER_TITLE } from '../../../ui/header-title.tsx';
import type { Comment, CommunityWorkout, Visibility } from '@gt/contracts';
import { Link, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { Avatar } from '../../../community/Avatar.tsx';
import { REPORT_REASONS, VISIBILITY_OPTIONS, VISIBILITY_SHORT } from '../../../community/format.ts';
import { LikeButton } from '../../../community/LikeButton.tsx';
import { ReportNotice } from '../../../community/ReportNotice.tsx';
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
import { announce, moveFocus } from '../../../ui/a11y.ts';
import { ConfirmPanel, EmptyState, LoadError } from '../../../ui/feedback.tsx';
import { useConfirm } from '../../../ui/use-confirm.ts';
import { Icon } from '../../../ui/icons.tsx';
import { useReveal } from '../../../ui/reveal.ts';
import { color, size, space, type } from '../../../ui/theme.ts';
import { longTextProps, longTextStyle } from '../../../ui/long-text.ts';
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
  // Antwort auf eine Meldung, an der Stelle des Gemeldeten.
  const [reported, setReported] = useState<{
    targetId: string;
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [commentError, setCommentError] = useState('');
  const reveal = useReveal();
  const field = useRef<{ focus: () => void }>(null);
  // Beim Senden ist der Button gesperrt, im Browser fällt der Fokus dabei auf die Seite.
  const refocus = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    if (Platform.OS === 'web') field.current?.focus();
  }, [busy]);
  const [error, setError] = useState('');
  const [now] = useState(() => new Date());
  const confirm = useConfirm((comment: Comment) => comment.id);
  const commentList = useRef<ViewInstance>(null);

  const loadComments = useCallback(async () => {
    setComments(await network<Comment[]>('GET', `/workouts/${id}/comments`));
  }, [id]);

  // Bei jedem Fokus: Nach dem Blockieren im Profil darf nichts davon stehen bleiben.
  useFocusEffect(
    useCallback(() => {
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
    }, [id, loadComments]),
  );

  if (workout === undefined) {
    return <Screen>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }
  if (workout === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Workout' }} />
        <GoneNotice />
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
    setCommentError('');
    network<Comment>('POST', `/workouts/${id}/comments`, { body: draft })
      .then(async () => {
        setDraft('');
        await loadComments();
        refocus.current = true;
        announce('Kommentar gesendet.');
      })
      .catch((caught: unknown) => {
        // Die Meldung der API zum Feld, z. B. zu unzulässigen Wörtern.
        const field =
          caught instanceof ApiError
            ? caught.fields.find((entry) => entry.field === 'body')
            : undefined;
        setCommentError(field?.message ?? errorText(caught));
        reveal.request();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const report = (targetType: 'workout' | 'comment', targetId: string, reason: string) => {
    setReported(null);
    network('POST', '/reports', { targetType, targetId, reason })
      .then(() => {
        setReported({
          targetId,
          kind: 'success',
          text: 'Danke. Ein Admin sieht sich die Meldung an.',
        });
      })
      .catch((caught: unknown) => {
        setReported({ targetId, kind: 'error', text: errorText(caught) });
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
    <Screen reveal={reveal}>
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
          accessibilityLabel={`Profil von ${workout.author.displayName}`}
          title={workout.author.displayName}
          meta={`${formatWhen(workout.startedAt, now)} · ${VISIBILITY_SHORT[workout.visibility]}`}
          leading={<Avatar name={workout.author.displayName} size={36} />}
          href={`/community/person/${workout.author.userId}`}
        />
      </CardList>
      {reported?.targetId === workout.id && (
        <ReportNotice kind={reported.kind} text={reported.text} />
      )}
      <Text role="heading" aria-level={1} {...longTextProps} style={[styles.title, longTextStyle]}>
        {workout.name}
      </Text>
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
            </View>
          );
        })}
        {workout.exercises.length > SHOWN_EXERCISES && !allExercises && (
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
                    <View style={styles.commentHead}>
                      {comment.author.userId === me?.id ? (
                        <Text style={styles.strong}>{comment.author.displayName}</Text>
                      ) : (
                        // Im Profil lässt sich die Person melden und blockieren.
                        // Echter Link: im Browser auch mit der Tastatur bedienbar.
                        <Link href={`/community/person/${comment.author.userId}`} asChild>
                          <Pressable
                            aria-label={`Profil von ${comment.author.displayName}`}
                            style={styles.authorLink}
                          >
                            <Text style={[styles.strong, styles.underline]}>
                              {comment.author.displayName}
                            </Text>
                          </Pressable>
                        </Link>
                      )}
                      <Text style={styles.meta}>· {formatWhen(comment.createdAt, now)}</Text>
                    </View>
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
                    {reported?.targetId === comment.id && (
                      <ReportNotice kind={reported.kind} text={reported.text} />
                    )}
                  </View>
                </View>
              ))}
            </CardList>
          )}
        </SettledRows>
        <Card style={styles.reply}>
          <Field
            focusRef={field}
            label="Kommentar"
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              setCommentError('');
            }}
            error={commentError === '' ? undefined : commentError}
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
      />
    </Screen>
  );
}

/** Fokusziel, wenn man nach dem Blockieren hierher zurückkommt und nichts mehr da ist. */
function GoneNotice() {
  const box = useRef<ViewInstance>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const timer = setTimeout(() => {
      moveFocus(box.current);
    }, 100);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <View ref={box} {...({ tabIndex: -1 } as object)}>
      <EmptyState icon="community">Dieses Workout ist nicht (mehr) sichtbar.</EmptyState>
    </View>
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
  commentActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  commentHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[1] },
  authorLink: { minHeight: size.target, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  reply: { gap: space[3] },
  strong: { ...type.bodySmallStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  body: { ...type.bodySmall, color: color.textSecondary },
});
