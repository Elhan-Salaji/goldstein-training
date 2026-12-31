/**
 * Laufendes Workout nach dem Entwurf „Logging (final)“. Jede Änderung wird
 * kurz danach gespeichert (PUT /workouts/:id). Die Offline-Sync aus ADR 0008
 * ersetzt das in der Handy-App später.
 */
import { announce, moveFocus, useReducedMotion, useReturnFocus } from '../../../ui/a11y.ts';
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
  AppState,
  Keyboard,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExercisePicker } from '../../../exercises/ExercisePicker.tsx';
import { api, ApiError, errorText } from '../../../lib/api.ts';
import { formatClock, formatKg, formatNumber } from '../../../lib/format.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { useSession } from '../../../lib/session.tsx';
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
  newKey,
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
import { AlreadyFinished, ChangedElsewhere, saverFor } from '../../../workout/saving.ts';
import { useNow } from '../../../workout/useNow.ts';

const SAVE_DELAY_MS = 700;
// Bis dahin gelten Höhen nach einem Haken oder beim Öffnen als noch nicht fest.
const SETTLE_MS = 600;
const TIGHT_FOOTER_SCALE = 1.6;

const FINISHED =
  'Dieses Workout wurde schon beendet. Deine letzten Änderungen wurden nicht übernommen.';
const NOT_DISCARDED = 'Dieses Workout wurde schon beendet. Es wurde nicht verworfen.';
const CHANGED =
  'Dieses Workout wurde inzwischen anderswo geändert. Deine nicht gespeicherten Änderungen wurden nicht übernommen.';

/** `gone`: Der Entwurf zählt nicht mehr (beendet oder überholt), nichts weiter tun. */
type SaveOutcome = { state: 'saved' | 'failed' | 'gone' } | { state: 'invalid'; reason: string };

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
  const column = useRef<ViewInstance>(null);
  const currentRow = useRef<ViewInstance>(null);
  // Zählt die abgehakten Sätze dieser Ansicht; danach rollt der nächste ins Bild.
  const [advance, setAdvance] = useState(0);
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  // Große Schrift: Die Fußleiste spart Höhe für die aktive Zeile.
  const tight = fontScale >= TIGHT_FOOTER_SCALE;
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
  // Während des Beendens und Verwerfens ändert sich nichts mehr.
  const locked = useRef(false);
  const release = useRef(() => {});
  // Anderswo beendet: Statt des Workouts steht nur noch diese Meldung da.
  const [ended, setEnded] = useState<string | null>(null);
  // Meldung, die ein späteres Speichern nicht wegräumen darf.
  const [notice, setNotice] = useState('');
  const [reloads, setReloads] = useState(0);
  const { me } = useSession();
  // Entwürfe gehören zu einem Konto: erst laden, wenn feststeht, wer angemeldet ist.
  const userId = me === undefined ? undefined : (me?.id ?? null);
  const saver = saverFor(id);

  // Laden: Workout, Messgrößen und die bisherigen Bestwerte je Übung.
  useEffect(() => {
    if (userId === undefined) return;
    const queued = saverFor(id);
    // Erst abwarten, was noch läuft: ein Beenden vom vorigen Bildschirm, dann Speicherungen.
    // Gesendet wird hier nichts, bevor der Serverstand da ist.
    queued.finishing
      .then(() => queued.settle())
      .then(() => Promise.all([api<WorkoutDetail>('GET', `/workouts/${id}`), metricsByType()]))
      .then(([detail, types]) => {
        const unsent = queued.unsent();
        const verdict = unsent === null ? null : queued.check(unsent, detail, types);
        if (detail.endedAt !== null) {
          if (verdict === 'finished') {
            locked.current = true;
            void queued.close();
            setEnded(FINISHED);
          } else {
            queued.forget();
            router.replace(`/workout/${id}/zusammenfassung?neu=1`);
          }
          return;
        }
        let loaded = fromDetail(detail, types);
        queued.accept(detail);
        if (verdict === 'apply' && unsent !== null) {
          // Neue Schlüssel: Die alten zählen nach einem Neuladen wieder von vorn.
          let restored: Draft = {
            ...unsent,
            exercises: unsent.exercises.map((exercise) => ({
              ...exercise,
              key: newKey(),
              sets: exercise.sets.map((set) => ({ ...set, key: newKey() })),
            })),
          };
          for (const exercise of loaded.exercises) {
            restored = withPreviousSets(restored, exercise.exerciseId, exercise.previousSets);
          }
          loaded = restored;
          queued.set(loaded);
          setSaveState('pending');
        } else if (verdict !== null) {
          queued.drop();
          setSaveState('saved');
          if (verdict === 'changed') setNotice(CHANGED);
        }
        latest.current = loaded;
        setByType(types);
        setDraft(loaded);
      })
      .catch((caught: unknown) => {
        // Der Entwurf bleibt, auch bei 401 und 404: Er läuft von selbst ab.
        setError(errorText(caught));
      });
  }, [id, userId, reloads]);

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

  const save = useCallback(async (): Promise<SaveOutcome> => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    if (!saver.pending) return { state: 'saved' };
    setSaveState('saving');
    try {
      await saver.flush();
      // Während des Speicherns kann schon die nächste Änderung gekommen sein.
      setSaveState(saver.pending ? 'pending' : 'saved');
      setError('');
      return { state: 'saved' };
    } catch (caught) {
      if (caught instanceof AlreadyFinished) {
        if (caught.lost) {
          // Die Sicherung bleibt, bis die Meldung weggetippt ist: auch über ein Neuladen.
          locked.current = true;
          void saver.close();
          setEnded(FINISHED);
        } else {
          saver.forget();
          router.replace(`/workout/${id}/zusammenfassung?neu=1`);
        }
        return { state: 'gone' };
      }
      if (caught instanceof ChangedElsewhere) {
        saver.drop();
        setSaveState('saved');
        setNotice(CHANGED);
        setDraft(null);
        setReloads((count) => count + 1);
        return { state: 'gone' };
      }
      setSaveState('error');
      // Abgelehnte Werte sind kein Verbindungsproblem.
      if (caught instanceof ApiError && caught.status === 400) {
        const reason = caught.fields[0]?.message ?? caught.message;
        setError(`Nicht gespeichert: ${reason}`);
        return { state: 'invalid', reason };
      }
      setError(`Nicht gespeichert: ${errorText(caught)}`);
      return { state: 'failed' };
    }
  }, [saver, id]);

  // Zurück im Browser, Geste, Seitenwechsel: sofort senden, was noch wartet.
  useEffect(
    () => () => {
      void saver.flush().catch(() => undefined);
    },
    [saver],
  );

  // Nach einem Fehler erneut versuchen, wenn die App wiederkommt oder das Netz da ist;
  // geht sie in den Hintergrund, nicht auf den Zeitgeber warten.
  useEffect(() => {
    const retry = () => {
      if (saver.pending && !locked.current) void save();
    };
    const subscription = AppState.addEventListener('change', retry);
    if (Platform.OS === 'web') window.addEventListener('online', retry);
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', retry);
    };
  }, [save, saver]);

  // Die aktive Satzzeile ins Bild: nach jedem Haken, beim Öffnen und bei anderer Schriftgröße.
  // Nicht im Browser: Dort rutschte sonst das per Tastatur abgehakte Kästchen aus dem Bild.
  const settling = useRef(false);
  const showCurrent = useCallback(() => {
    const view = column.current;
    if (!settling.current || view === null) return;
    currentRow.current?.measureLayout(view, (_x, y) => {
      // y zählt ab der Spalte, davor liegt der Innenabstand space[4] der Liste.
      scroll.current?.scrollTo({ y: Math.max(0, y), animated: !reducedMotion });
    });
  }, [reducedMotion]);
  const loaded = draft !== null;
  useEffect(() => {
    if (!loaded || Platform.OS === 'web') return;
    // Kurz offen halten: Pausenleiste, Fußzeile und Schrift ändern die Höhen noch.
    settling.current = true;
    const first = setTimeout(showCurrent, 50);
    const last = setTimeout(() => {
      showCurrent();
      settling.current = false;
    }, SETTLE_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(last);
    };
  }, [advance, fontScale, loaded, showCurrent]);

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
    if (locked.current) return;
    saver.set(next);
    setNotice('');
    latest.current = next;
    setDraft(next);
    setSaveState('pending');
    if (openSets(next) === 0) setConfirmFinish(false);
  };

  if (ended !== null) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.main}>
          <View style={styles.column}>
            <Notice kind="error">{ended}</Notice>
            <Button
              label="Zur Zusammenfassung"
              stretch
              onPress={() => {
                saver.forget();
                router.replace(`/workout/${id}/zusammenfassung?neu=1`);
              }}
            />
          </View>
        </View>
      </View>
    );
  }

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
  const sets = draft.exercises.flatMap((exercise) => exercise.sets);
  const done = sets.filter((set) => set.completed).length;
  const open = openSets(draft);
  const currentExercise = position === null ? undefined : draft.exercises[position.exercise];
  const nextExercise =
    position === null
      ? undefined
      : draft.exercises.slice(position.exercise + 1).find((exercise) => exercise.sets.length > 0);

  const toggle = (exerciseIndex: number, setIndex: number, fromFooter = false) => {
    if (locked.current) return;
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
      setAdvance((count) => count + 1);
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

  const unlock = () => {
    release.current();
    locked.current = false;
    setFinishing(false);
  };

  const complete = async () => {
    setConfirmFinish(false);
    setFinishing(true);
    locked.current = true;
    release.current = saver.beginFinish();
    Keyboard.dismiss();
    // Auch ohne offene Änderung: Beendet wird nur, wenn der Stand beim Server ankommt.
    if (latest.current !== null) saver.set(latest.current);
    const outcome = await save();
    if (outcome.state === 'gone') {
      // Anderswo geändert: Der neu geladene Stand lässt sich wieder bearbeiten.
      unlock();
      return;
    }
    if (outcome.state !== 'saved') {
      // Offen lassen: Die Eingaben stehen nur hier. „Fertig“ versucht es erneut.
      const message =
        outcome.state === 'invalid'
          ? `Noch nicht beendet: ${outcome.reason} Korrigiere den Wert und tippe erneut auf „Fertig“.`
          : 'Noch nicht beendet: Deine Eingaben ließen sich nicht speichern. Prüf die Verbindung und tippe erneut auf „Fertig“.';
      if (error === message) announce(message);
      setError(message);
      unlock();
      return;
    }
    try {
      const result = await api<WorkoutFinishResult>('POST', `/workouts/${id}/finish`, {});
      saver.forget();
      release.current();
      rememberFinish(result);
      router.replace(`/workout/${id}/zusammenfassung?neu=1`);
    } catch (caught) {
      // Ohne klare Ablehnung kann die API trotzdem beendet haben.
      if (!(caught instanceof ApiError) || caught.status === 0 || caught.status >= 500) {
        saver.doubtful = true;
      }
      setError(errorText(caught));
      unlock();
    }
  };

  const minimize = async () => {
    if (locked.current) return;
    const outcome = await save();
    if (outcome.state === 'saved') {
      router.replace('/');
      return;
    }
    if (outcome.state === 'gone') return;
    const message =
      outcome.state === 'invalid'
        ? `Nicht minimiert: ${outcome.reason} Korrigiere den Wert und versuch es noch einmal.`
        : 'Nicht minimiert: Deine Eingaben ließen sich nicht speichern. Prüf die Verbindung und versuch es noch einmal.';
    if (error === message) announce(message);
    setError(message);
  };

  const discard = async () => {
    locked.current = true;
    setNotice('');
    if (timer.current !== null) clearTimeout(timer.current);
    // Kein PUT darf das Löschen überholen.
    await saver.close();
    try {
      // Ein veralteter Tab darf kein inzwischen beendetes Workout löschen.
      const detail = await api<WorkoutDetail>('GET', `/workouts/${id}`);
      if (detail.endedAt !== null) {
        setEnded(NOT_DISCARDED);
        return;
      }
      await api('DELETE', `/workouts/${id}`);
      saver.forget();
      router.replace('/');
    } catch (caught) {
      // Schon anderswo verworfen: Dann ist das Ziel erreicht.
      if (caught instanceof ApiError && caught.status === 404) {
        saver.forget();
        router.replace('/');
        return;
      }
      saver.reopen();
      locked.current = false;
      // Direkt speichern: Der Zeitgeber ist gelöscht und startet nicht von selbst neu.
      void save();
      setNotice(`Nicht verworfen: ${errorText(caught)}`);
    }
  };

  const dropSet = (exerciseIndex: number, setIndex: number) => {
    if (locked.current) return;
    const exercise = draft.exercises[exerciseIndex];
    const set = exercise?.sets[setIndex];
    if (exercise === undefined || set === undefined) return;
    change(removeSet(draft, { exercise: exerciseIndex, set: setIndex }));
    setRemovedSet({ exercise: exercise.key, index: setIndex, set });
    announce(`Satz ${String(setIndex + 1)} ${exercise.name} entfernt. Rückgängig ist möglich.`);
  };

  const restoreSet = () => {
    if (removedSet === null || locked.current) return;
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
  const footerText =
    (footerProblem === null ? undefined : problems[footerProblem]) ?? (notice || error);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, title: draft.name }} />
      <ScreenHeader
        title={draft.name}
        backIcon="down"
        backLabel="Workout minimieren"
        onBack={() => {
          void minimize();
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
              ? // Geschützt, damit „2 von 3“ nicht umbricht.
                `Übung ${String(Math.min(total, (position?.exercise ?? total - 1) + 1))}\u00a0von\u00a0${String(total)}`
              : '',
          ]
            .filter((part) => part !== '')
            .join(' · ')}
        </Text>
        <ProgressBar
          value={done}
          max={sets.length}
          label={`Fortschritt: ${String(done)} von ${String(sets.length)} Sätzen`}
          text={`${String(done)} von ${String(sets.length)} Sätzen`}
        />
      </ScreenHeader>
      {rest !== null && <RestTimer rest={rest} now={now} onChange={setRest} />}
      {rest !== null && exactHint && <ExactRestHint onAllow={allowExact} onHide={hideExact} />}

      <ScrollView
        ref={scroll}
        // Die Rückfrage steht am Listenende: ganz ins Bild rollen.
        onContentSizeChange={() => {
          if (confirmDiscard) scroll.current?.scrollToEnd();
          else showCurrent();
        }}
        onLayout={showCurrent}
        // Wer selbst rollt, wird nicht zurückgeholt.
        onScrollBeginDrag={() => {
          settling.current = false;
        }}
        keyboardShouldPersistTaps="handled"
        style={[{ flex: 1 }, finishing && styles.locked]}
        contentContainerStyle={styles.main}
      >
        <View ref={column} collapsable={false} style={styles.column}>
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
              {...(position?.exercise === exerciseIndex ? { currentRef: currentRow } : {})}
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
        <View
          style={[
            styles.footer,
            { paddingBottom: space[4] + insets.bottom },
            finishing && styles.locked,
          ]}
        >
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
                    label={`Satz ${setLabel(currentExercise.sets, position.set)} abhaken${tight ? '\n' : ' · '}Pause ${restLabel}`}
                    accessibilityLabel={`Satz ${setLabel(currentExercise.sets, position.set)} abhaken · Pause ${restLabel}, ${currentExercise.name}`}
                    stretch
                    // Nicht abhaken, während das Entfernen dieser Übung abgefragt wird.
                    disabled={removing.includes(currentExercise.key)}
                    onPress={() => {
                      toggle(position.exercise, position.set, true);
                    }}
                  />
                  {!tight && (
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
                  )}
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
  locked: { pointerEvents: 'none', opacity: 0.5 },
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
