/**
 * Laufendes Workout nach dem Entwurf „Logging (final)“. Jede Änderung wird
 * kurz danach gespeichert (PUT /workouts/:id). Die Offline-Sync aus ADR 0008
 * ersetzt das in der Handy-App später.
 */
import { announce, moveFocus, useReturnFocus } from '../../../ui/a11y.ts';
import { whenFocusFree } from '../../../ui/overlay.ts';
import type {
  ExerciseStats,
  ExerciseSummary,
  PreviousSets,
  WorkoutDetail,
  WorkoutFinishResult,
} from '@gt/contracts';
import type { Bests } from '@gt/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../../exercises/ExercisePicker.tsx';
import { api, errorText } from '../../../lib/api.ts';
import { formatClock, formatKg, formatNumber } from '../../../lib/format.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { Button, Loading } from '../../../ui/components.tsx';
import {
  ConfirmPanel,
  EmptyState,
  Notice,
  ProgressBar,
  SaveStatus,
} from '../../../ui/feedback.tsx';
import { ScreenHeader } from '../../../ui/ScreenHeader.tsx';
import { color, layout, space, stroke, type } from '../../../ui/theme.ts';
import {
  addSet,
  appendExercise,
  currentPosition,
  DEFAULT_REST_SECONDS,
  type Draft,
  fillFromPrevious,
  finishedExercises,
  type DraftSet,
  fromDetail,
  insertSet,
  liveVolume,
  type MetricsByType,
  openSets,
  removeExercise,
  removeSet,
  setLabel,
  setProblem,
  toInput,
  updateExercise,
  updateSet,
  withPreviousSets,
} from '../../../workout/draft.ts';
import {
  allowExactRest,
  hideExactRestHint,
  restOverFeedback,
  scheduleRestEnd,
  tapFeedback,
  useWorkoutAwake,
  wantsExactRestHint,
} from '../../../native/feedback';
import { ExerciseBlock } from '../../../workout/ExerciseBlock.tsx';
import { rememberFinish } from '../../../workout/finished.ts';
import { ExactRestHint, type Rest, RestTimer } from '../../../workout/RestTimer.tsx';
import { useNow } from '../../../workout/useNow.ts';

const SAVE_DELAY_MS = 700;

type SaveState = 'saved' | 'pending' | 'saving' | 'error';

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [bests, setBests] = useState<Record<string, Bests>>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [rest, setRest] = useState<Rest | null>(null);
  const [exactHint, setExactHint] = useState(false);
  const [alarmRound, setAlarmRound] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [error, setError] = useState('');
  // Satz, dessen Fehler über die Fußleiste ausgelöst wurde und deshalb dort steht.
  const [footerProblem, setFooterProblem] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const trigger = useReturnFocus(confirmDiscard);
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const finishTrigger = useReturnFocus(confirmFinish);
  // Erneutes „Fertig“ baut die Rückfrage neu auf, damit sie wieder den Fokus bekommt.
  const [finishRound, setFinishRound] = useState(0);
  // Übungen, deren Entfernen gerade abgefragt wird, und die nach dem Entfernen fokussierte.
  const [removing, setRemoving] = useState<string[]>([]);
  const [focusExercise, setFocusExercise] = useState<string | null>(null);
  const addButton = useRef<ViewInstance>(null);
  // Der zuletzt über das Menü entfernte Satz, solange er sich zurückholen lässt.
  const [removedSet, setRemovedSet] = useState<{
    exercise: string;
    index: number;
    set: DraftSet;
  } | null>(null);

  // Während des Trainings bleibt der Bildschirm an.
  useWorkoutAwake();

  const latest = useRef<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Laden: Workout, Messgrößen und die bisherigen Bestwerte je Übung.
  useEffect(() => {
    Promise.all([api<WorkoutDetail>('GET', `/workouts/${id}`), metricsByType()])
      .then(([detail, types]) => {
        if (detail.endedAt !== null) {
          router.replace(`/workout/${id}/zusammenfassung`);
          return;
        }
        const loaded = fromDetail(detail, types);
        latest.current = loaded;
        setByType(types);
        setDraft(loaded);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  const exerciseIds = draft?.exercises.map((exercise) => exercise.exerciseId).join(',') ?? '';
  useEffect(() => {
    const missing = exerciseIds.split(',').filter((entry) => entry !== '' && !(entry in bests));
    if (missing.length === 0) return;
    Promise.all(
      [...new Set(missing)].map(async (exerciseId) => {
        const stats = await api<ExerciseStats>('GET', `/stats/exercises/${exerciseId}?range=1m`);
        const values: Bests = {};
        for (const record of stats.records) values[record.type] = record.value;
        return [exerciseId, values] as const;
      }),
    )
      .then((entries) => {
        setBests((previous) => ({ ...previous, ...Object.fromEntries(entries) }));
      })
      .catch(() => {
        // Ohne Bestwerte fehlt nur die Rekord-Vorschau.
      });
  }, [exerciseIds, bests]);

  // false: Die Eingaben sind nicht beim Server.
  const save = useCallback(async (): Promise<boolean> => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const current = latest.current;
    if (current === null || byType === null) return true;
    setSaveState('saving');
    try {
      await api<WorkoutDetail>('PUT', `/workouts/${id}`, toInput(current, byType));
      // Während des Speicherns kann schon die nächste Änderung gekommen sein.
      setSaveState(latest.current === current ? 'saved' : 'pending');
      setError('');
      return true;
    } catch (caught) {
      setSaveState('error');
      setError(`Nicht gespeichert: ${errorText(caught)}`);
      return false;
    }
  }, [byType, id]);

  // Nach dem Tippen kurz warten, dann speichern.
  useEffect(() => {
    if (saveState !== 'pending') return;
    timer.current = setTimeout(() => {
      void save();
    }, SAVE_DELAY_MS);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [saveState, draft, save]);

  // Mitteilung zum Pausenende, falls die App dann im Hintergrund liegt.
  const restEndsAt = rest?.endsAt ?? null;
  const nextName = useRef('');
  useEffect(() => {
    if (restEndsAt === null) return;
    let cancel: (() => void) | null = null;
    let gone = false;
    void scheduleRestEnd(Math.round((restEndsAt - Date.now()) / 1000), nextName.current)
      .then((cancelNow) => {
        if (gone) cancelNow();
        else cancel = cancelNow;
        return wantsExactRestHint();
      })
      .then((wanted) => {
        if (!gone) setExactHint(wanted);
      });
    return () => {
      gone = true;
      cancel?.();
    };
    // alarmRound plant die Mitteilung neu, sobald genaue Alarme erlaubt sind.
  }, [restEndsAt, alarmRound]);

  const allowExact = () => {
    void allowExactRest().then((allowed) => {
      if (!allowed) return;
      setExactHint(false);
      setAlarmRound((round) => round + 1);
    });
  };
  const hideExact = () => {
    setExactHint(false);
    void hideExactRestHint();
  };

  // Im Vordergrund: kurze Vibration, wenn die Pause abläuft.
  const restOver = restEndsAt !== null && now >= restEndsAt;
  useEffect(() => {
    if (restOver) restOverFeedback();
  }, [restOver]);

  const change = (next: Draft) => {
    latest.current = next;
    setDraft(next);
    setSaveState('pending');
    if (openSets(next) === 0) setConfirmFinish(false);
  };

  if (draft === null || byType === null) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        {error === '' ? (
          <Loading />
        ) : (
          <View style={styles.main}>
            <Notice kind="error">{error}</Notice>
          </View>
        )}
      </View>
    );
  }

  const position = currentPosition(draft);
  const elapsed = (now - Date.parse(draft.startedAt)) / 1000;
  const volume = liveVolume(draft, byType);
  const total = draft.exercises.length;
  const done = finishedExercises(draft);
  const open = openSets(draft);
  const currentExercise = position === null ? undefined : draft.exercises[position.exercise];
  const nextExercise =
    position === null
      ? undefined
      : draft.exercises.slice(position.exercise + 1).find((exercise) => exercise.sets.length > 0);

  const toggle = (exerciseIndex: number, setIndex: number, fromFooter = false) => {
    const exercise = draft.exercises[exerciseIndex];
    const original = exercise?.sets[setIndex];
    if (exercise === undefined || original === undefined) return;
    const metrics = byType[exercise.exerciseType] ?? [];
    // Leere Felder übernehmen beim Abhaken die grauen Werte vom letzten Mal (#141).
    const set = original.completed
      ? original
      : fillFromPrevious(original, exercise.previousSets[setIndex], metrics);
    if (!set.completed) {
      const problem = setProblem(metrics, set);
      if (problem !== null) {
        const message = `${exercise.name}: ${problem}`;
        // Dieselbe Meldung an derselben Stelle sagt sich nicht von selbst erneut an.
        if (problems[set.key] === message && (footerProblem === set.key) === fromFooter) {
          announce(message);
        }
        setProblems({ ...problems, [set.key]: message });
        setFooterProblem(fromFooter ? set.key : null);
        return;
      }
      tapFeedback();
      nextName.current = exercise.name;
      const seconds = exercise.restSeconds ?? DEFAULT_REST_SECONDS;
      setRest(seconds > 0 ? { endsAt: Date.now() + seconds * 1000, totalSeconds: seconds } : null);
    }
    setProblems(Object.fromEntries(Object.entries(problems).filter(([key]) => key !== set.key)));
    change(
      updateSet(draft, { exercise: exerciseIndex, set: setIndex }, (entry) => ({
        ...entry,
        values: set.values,
        completed: !entry.completed,
      })),
    );
  };

  const finish = async () => {
    // Sonst verdeckt ein alter Satzfehler die Meldung zu „Fertig“.
    setFooterProblem(null);
    if (!draft.exercises.some((exercise) => exercise.sets.some((set) => set.completed))) {
      const message = 'Hake mindestens einen Satz ab, bevor du das Workout beendest.';
      if (error === message) announce(message);
      setError(message);
      return;
    }
    if (open > 0) {
      setConfirmFinish(true);
      setFinishRound((current) => current + 1);
      return;
    }
    await complete();
  };

  const complete = async () => {
    setConfirmFinish(false);
    setFinishing(true);
    if (!(await save())) {
      // Offen lassen: Die Eingaben stehen nur hier. „Fertig“ versucht es erneut.
      const message =
        'Noch nicht beendet: Deine Eingaben ließen sich nicht speichern. Prüf die Verbindung und tippe erneut auf „Fertig“.';
      if (error === message) announce(message);
      setError(message);
      setFinishing(false);
      return;
    }
    try {
      const result = await api<WorkoutFinishResult>('POST', `/workouts/${id}/finish`, {});
      rememberFinish(result);
      router.replace(`/workout/${id}/zusammenfassung`);
    } catch (caught) {
      setError(errorText(caught));
      setFinishing(false);
    }
  };

  const discard = async () => {
    try {
      if (timer.current !== null) clearTimeout(timer.current);
      await api('DELETE', `/workouts/${id}`);
      router.replace('/');
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const dropSet = (exerciseIndex: number, setIndex: number) => {
    const exercise = draft.exercises[exerciseIndex];
    const set = exercise?.sets[setIndex];
    if (exercise === undefined || set === undefined) return;
    change(removeSet(draft, { exercise: exerciseIndex, set: setIndex }));
    setRemovedSet({ exercise: exercise.key, index: setIndex, set });
    announce(`Satz ${String(setIndex + 1)} ${exercise.name} entfernt. Rückgängig ist möglich.`);
  };

  const restoreSet = () => {
    if (removedSet === null) return;
    const exerciseIndex = draft.exercises.findIndex((entry) => entry.key === removedSet.exercise);
    const exercise = draft.exercises[exerciseIndex];
    if (exercise === undefined) return;
    change(insertSet(draft, { exercise: exerciseIndex, set: removedSet.index }, removedSet.set));
    setRemovedSet(null);
    // Der Button verschwindet: Fokus auf das Menü der Übung.
    setFocusExercise(exercise.key);
    announce(`Satz ${String(removedSet.index + 1)} ${exercise.name} wiederhergestellt.`);
  };

  const addExercise = (exercise: ExerciseSummary) => {
    setPicking(false);
    const next = appendExercise(draft, {
      exerciseId: exercise.id,
      name: exercise.name,
      exerciseType: exercise.exerciseType,
      thumbnail: exercise.thumbnail,
    });
    change(next);
    // Fokus auf die neue Übung, statt zurück ans Ende der Liste.
    setFocusExercise(next.exercises.at(-1)?.key ?? null);
    // Ohne diese Abfrage blieben „Letztes Mal“ und die grauen Werte leer (#141).
    api<PreviousSets>(
      'GET',
      `/workouts/${id}/previous-sets?exerciseId=${encodeURIComponent(exercise.id)}`,
    )
      .then((previous) => {
        const current = latest.current;
        if (current === null) return;
        const next = withPreviousSets(current, previous.exerciseId, previous.sets);
        if (next === current) return;
        latest.current = next;
        setDraft(next);
      })
      .catch(() => {
        // Ohne die Werte vom letzten Mal fehlen nur die Spalte und die Vorschläge.
      });
  };

  const restLabel = formatClock(currentExercise?.restSeconds ?? DEFAULT_REST_SECONDS);
  const footerText = (footerProblem === null ? undefined : problems[footerProblem]) ?? error;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, title: draft.name }} />
      <ScreenHeader
        title={draft.name}
        backIcon="down"
        backLabel="Workout minimieren"
        onBack={() => {
          void save().then(() => {
            router.replace('/');
          });
        }}
        action={
          <Button
            ref={finishTrigger}
            label="Fertig"
            variant="secondary"
            busy={finishing}
            onPress={() => {
              void finish();
            }}
          />
        }
      >
        <Text style={styles.meta}>
          {[
            formatClock(elapsed),
            volume > 0 ? formatKg(volume) : '',
            total > 0
              ? `Übung ${String(Math.min(total, (position?.exercise ?? total - 1) + 1))} von ${String(total)}`
              : '',
          ]
            .filter((part) => part !== '')
            .join(' · ')}
        </Text>
        <ProgressBar
          value={done}
          max={total}
          label={`Fortschritt: ${String(done)} von ${String(total)} Übungen`}
          text={`${String(done)} von ${String(total)}`}
        />
      </ScreenHeader>
      {rest !== null && <RestTimer rest={rest} now={now} onChange={setRest} />}
      {rest !== null && exactHint && <ExactRestHint onAllow={allowExact} onHide={hideExact} />}

      <ScrollView
        ref={scroll}
        // Die Rückfrage steht am Listenende: ganz ins Bild rollen.
        onContentSizeChange={() => {
          if (confirmDiscard) scroll.current?.scrollToEnd();
        }}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={styles.main}
      >
        <View style={styles.column}>
          {saveState !== 'error' && <SaveStatus saving={saveState !== 'saved'} />}
          {draft.exercises.length === 0 && (
            <EmptyState icon="exercises">Füge die erste Übung hinzu, um loszulegen.</EmptyState>
          )}
          {draft.exercises.map((exercise, exerciseIndex) => (
            <ExerciseBlock
              key={exercise.key}
              exercise={exercise}
              metrics={byType[exercise.exerciseType] ?? []}
              bests={bests[exercise.exerciseId]}
              currentSet={position?.exercise === exerciseIndex ? position.set : null}
              problems={problems}
              footerProblem={footerProblem}
              onValue={(setIndex, key, text) => {
                change(
                  updateSet(draft, { exercise: exerciseIndex, set: setIndex }, (set) => ({
                    ...set,
                    values: { ...set.values, [key]: text },
                  })),
                );
              }}
              onToggle={(setIndex) => {
                toggle(exerciseIndex, setIndex);
              }}
              onSetType={(setIndex, setType) => {
                change(
                  updateSet(draft, { exercise: exerciseIndex, set: setIndex }, (set) => ({
                    ...set,
                    setType,
                  })),
                );
              }}
              onAddSet={() => {
                // Danach stimmte die alte Stelle nicht mehr.
                if (removedSet?.exercise === exercise.key) setRemovedSet(null);
                change(updateExercise(draft, exerciseIndex, addSet));
              }}
              onRemoveSet={(setIndex) => {
                dropSet(exerciseIndex, setIndex);
              }}
              removedSet={removedSet?.exercise === exercise.key ? removedSet.index + 1 : null}
              onRestoreSet={restoreSet}
              confirmRemove={removing.includes(exercise.key)}
              takeFocus={focusExercise === exercise.key}
              onFocused={() => {
                setFocusExercise(null);
              }}
              onConfirmRemove={(asking) => {
                setRemoving((keys) => [
                  ...keys.filter((key) => key !== exercise.key),
                  ...(asking ? [exercise.key] : []),
                ]);
              }}
              onRemove={() => {
                change(removeExercise(draft, exerciseIndex));
                // Fokus auf die Nachbarübung, ohne Nachbarn auf „Übung hinzufügen“.
                const neighbour =
                  draft.exercises[exerciseIndex + 1] ?? draft.exercises[exerciseIndex - 1];
                // Wird der Nachbar selbst gerade abgefragt, hat er keinen Menüknopf.
                if (neighbour === undefined || removing.includes(neighbour.key)) {
                  // Erst wenn das Menü zu ist, sonst holt es sich den Fokus zurück.
                  whenFocusFree(() => requestAnimationFrame(() => moveFocus(addButton.current)));
                } else setFocusExercise(neighbour.key);
              }}
            />
          ))}
          <Button
            ref={addButton}
            label="+ Übung hinzufügen"
            variant="secondary"
            stretch
            onPress={() => {
              setPicking(true);
            }}
          />
          <View style={styles.discard}>
            {confirmDiscard ? (
              <ConfirmPanel
                text="Das Workout und alle Sätze werden gelöscht. Das lässt sich nicht rückgängig machen."
                confirmLabel="Verwerfen"
                cancelLabel="Behalten"
                onConfirm={() => void discard()}
                onCancel={() => {
                  setConfirmDiscard(false);
                }}
              />
            ) : (
              <Button
                ref={trigger}
                label="Workout verwerfen"
                variant="danger"
                stretch
                compact
                onPress={() => {
                  setConfirmDiscard(true);
                }}
              />
            )}
          </View>
        </View>
      </ScrollView>

      {(position !== null || footerText !== '') && (
        <View style={[styles.footer, { paddingBottom: space[4] + insets.bottom }]}>
          <View style={[styles.column, styles.footerColumn]}>
            {footerText !== '' && <Notice kind="error">{footerText}</Notice>}
            {confirmFinish && open > 0 ? (
              // Statt des Fußbuttons: Hier ist die Rückfrage immer im Bild.
              <ConfirmPanel
                key={finishRound}
                text={`Noch ${String(open)} ${open === 1 ? 'Satz' : 'Sätze'} offen. Offene Sätze zählen nicht, und nach dem Beenden kannst du nichts mehr eintragen.`}
                confirmLabel="Trotzdem beenden"
                cancelLabel="Weiter trainieren"
                onConfirm={() => void complete()}
                onCancel={() => {
                  setConfirmFinish(false);
                }}
              />
            ) : (
              position !== null &&
              currentExercise !== undefined && (
                <>
                  <Button
                    label={`Satz ${setLabel(currentExercise.sets, position.set)} abhaken · Pause ${restLabel}`}
                    accessibilityLabel={`Satz ${setLabel(currentExercise.sets, position.set)} abhaken · Pause ${restLabel}, ${currentExercise.name}`}
                    stretch
                    // Nicht abhaken, während das Entfernen dieser Übung abgefragt wird.
                    disabled={removing.includes(currentExercise.key)}
                    onPress={() => {
                      toggle(position.exercise, position.set, true);
                    }}
                  />
                  <Text style={[styles.meta, styles.next]}>
                    {nextExercise === undefined
                      ? `${currentExercise.name}: noch ${formatNumber(
                          currentExercise.sets.filter((set) => !set.completed).length,
                          0,
                        )} offen`
                      : `Als Nächstes: ${nextExercise.name}${
                          nextExercise.supersetGroup !== null &&
                          nextExercise.supersetGroup === currentExercise.supersetGroup
                            ? ' (Supersatz)'
                            : ''
                        }`}
                  </Text>
                </>
              )
            )}
          </View>
        </View>
      )}

      <ExercisePicker
        visible={picking}
        onClose={() => {
          setPicking(false);
        }}
        onSelect={addExercise}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  meta: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
  main: { padding: space[4], alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.appColumnForm, gap: space[4] },
  discard: { marginTop: space[4] },
  footer: {
    paddingTop: space[3],
    paddingHorizontal: space[4],
    backgroundColor: color.surface1,
    borderTopWidth: stroke.thin,
    borderTopColor: color.borderSubtle,
    alignItems: 'center',
  },
  footerColumn: { gap: space[2] },
  next: { textAlign: 'center' },
});
