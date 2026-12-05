/**
 * Laufendes Workout nach dem Entwurf „Logging (final)“. Jede Änderung wird
 * kurz danach gespeichert (PUT /workouts/:id). Die Offline-Sync aus ADR 0008
 * ersetzt das in der Handy-App später.
 */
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
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../../exercises/ExercisePicker.tsx';
import { api, errorText } from '../../../lib/api.ts';
import { formatClock, formatKg, formatNumber } from '../../../lib/format.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { Button, colors, corner, ErrorText, Loading } from '../../../ui/components.tsx';
import { Icon } from '../../../ui/icons.tsx';
import {
  addSet,
  appendExercise,
  currentPosition,
  DEFAULT_REST_SECONDS,
  type Draft,
  fillFromPrevious,
  finishedExercises,
  fromDetail,
  liveVolume,
  type MetricsByType,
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
  const [picking, setPicking] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [finishing, setFinishing] = useState(false);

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

  const save = useCallback(async () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const current = latest.current;
    if (current === null || byType === null) return;
    setSaveState('saving');
    try {
      await api<WorkoutDetail>('PUT', `/workouts/${id}`, toInput(current, byType));
      // Während des Speicherns kann schon die nächste Änderung gekommen sein.
      setSaveState(latest.current === current ? 'saved' : 'pending');
      setError('');
    } catch (caught) {
      setSaveState('error');
      setError(`Nicht gespeichert: ${errorText(caught)}`);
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
  };

  if (draft === null || byType === null) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        {error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}
      </View>
    );
  }

  const position = currentPosition(draft);
  const elapsed = (now - Date.parse(draft.startedAt)) / 1000;
  const volume = liveVolume(draft, byType);
  const total = draft.exercises.length;
  const done = finishedExercises(draft);
  const currentExercise = position === null ? undefined : draft.exercises[position.exercise];
  const nextExercise =
    position === null
      ? undefined
      : draft.exercises.slice(position.exercise + 1).find((exercise) => exercise.sets.length > 0);

  const toggle = (exerciseIndex: number, setIndex: number) => {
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
        setProblems({ ...problems, [set.key]: problem });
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
    if (!draft.exercises.some((exercise) => exercise.sets.some((set) => set.completed))) {
      setError('Hake mindestens einen Satz ab, bevor du das Workout beendest.');
      return;
    }
    setFinishing(true);
    await save();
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

  const addExercise = (exercise: ExerciseSummary) => {
    setPicking(false);
    change(
      appendExercise(draft, {
        exerciseId: exercise.id,
        name: exercise.name,
        exerciseType: exercise.exerciseType,
        thumbnail: exercise.thumbnail,
      }),
    );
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

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, title: draft.name }} />
      <View style={styles.header}>
        <Pressable
          role="button"
          aria-label="Workout minimieren"
          onPress={() => {
            void save().then(() => {
              router.replace('/');
            });
          }}
          style={styles.iconButton}
        >
          <Icon name="down" color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text role="heading" aria-level={1} style={styles.title} numberOfLines={1}>
            {draft.name}
          </Text>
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
        </View>
        <Pressable
          role="button"
          disabled={finishing}
          onPress={() => {
            void finish();
          }}
          style={styles.finish}
        >
          <Text style={styles.finishText}>{finishing ? '…' : 'Fertig'}</Text>
        </Pressable>
      </View>
      <View
        style={styles.progress}
        role="progressbar"
        aria-label={`Fortschritt: ${String(done)} von ${String(total)} Übungen`}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <View
          style={[
            styles.progressFill,
            { width: `${String(total === 0 ? 0 : Math.round((done / total) * 100))}%` },
          ]}
        />
      </View>
      {rest !== null && <RestTimer rest={rest} now={now} onChange={setRest} />}
      {rest !== null && exactHint && <ExactRestHint onAllow={allowExact} onHide={hideExact} />}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={styles.main}
      >
        <View style={styles.column}>
          <SaveStatus state={saveState} />
          <ErrorText>{error}</ErrorText>
          {draft.exercises.length === 0 && (
            <Text style={styles.meta}>Füge die erste Übung hinzu, um loszulegen.</Text>
          )}
          {draft.exercises.map((exercise, exerciseIndex) => (
            <ExerciseBlock
              key={exercise.key}
              exercise={exercise}
              metrics={byType[exercise.exerciseType] ?? []}
              bests={bests[exercise.exerciseId]}
              currentSet={position?.exercise === exerciseIndex ? position.set : null}
              problems={problems}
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
                change(updateExercise(draft, exerciseIndex, addSet));
              }}
              onRemoveSet={(setIndex) => {
                change(removeSet(draft, { exercise: exerciseIndex, set: setIndex }));
              }}
              onRemove={() => {
                change(removeExercise(draft, exerciseIndex));
              }}
            />
          ))}
          <Button
            label="+ Übung hinzufügen"
            variant="secondary"
            stretch
            onPress={() => {
              setPicking(true);
            }}
          />
          {confirmDiscard ? (
            <View style={styles.confirm}>
              <Text style={styles.meta}>
                Das Workout und alle Sätze werden gelöscht. Das lässt sich nicht rückgängig machen.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label="Verwerfen" variant="danger" onPress={() => void discard()} />
                <Button
                  label="Behalten"
                  variant="secondary"
                  onPress={() => {
                    setConfirmDiscard(false);
                  }}
                />
              </View>
            </View>
          ) : (
            <Pressable
              role="button"
              onPress={() => {
                setConfirmDiscard(true);
              }}
            >
              <Text style={styles.discard}>Workout verwerfen</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      {position !== null && currentExercise !== undefined && (
        <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.column}>
            <Button
              label={`Satz ${setLabel(currentExercise.sets, position.set)} abhaken · Pause ${restLabel}`}
              stretch
              onPress={() => {
                toggle(position.exercise, position.set);
              }}
            />
            <Text style={[styles.meta, { textAlign: 'center' }]}>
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

function SaveStatus({ state }: { state: SaveState }) {
  if (state === 'error') return null;
  return (
    <Text style={styles.saveStatus} aria-live="polite">
      {state === 'saved' ? 'Gespeichert' : 'Speichert …'}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: 16,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700', textTransform: 'uppercase' },
  meta: { color: colors.muted, fontSize: 13 },
  finish: {
    backgroundColor: colors.accent,
    borderRadius: corner.button,
    height: 40,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  finishText: {
    color: colors.background,
    fontWeight: '700',
    fontSize: 13,
    textTransform: 'uppercase',
  },
  progress: { height: 4, backgroundColor: colors.surface, marginHorizontal: 16, marginBottom: 10 },
  progressFill: { height: 4, backgroundColor: colors.accent },
  main: { padding: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 640, gap: 18 },
  saveStatus: { color: '#747474', fontSize: 12, textAlign: 'right', marginBottom: -10 },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
  discard: { color: colors.danger, fontSize: 14, textAlign: 'center', paddingVertical: 8 },
  footer: {
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.surface,
    alignItems: 'center',
  },
});
