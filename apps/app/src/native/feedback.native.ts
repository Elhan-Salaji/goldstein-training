/**
 * Rückmeldung beim Training auf iOS und Android (#85): kurze Vibration beim
 * Abhaken, eine deutlichere am Ende der Pause, und eine Mitteilung, wenn die
 * Pause vorbei ist, während die App im Hintergrund liegt.
 */
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import * as Notifications from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

// Im Vordergrund zeigt die App selbst den Timer, keine zweite Meldung.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
});

/** Bildschirm bleibt an, solange der Screen offen ist (laufendes Workout). */
export function useWorkoutAwake(): void {
  useKeepAwake('workout');
}

export function tapFeedback(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export function restOverFeedback(): void {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

let asked = false;

/** Plant die Mitteilung „Pause vorbei“. Gibt eine Funktion zum Absagen zurück. */
export async function scheduleRestEnd(seconds: number, next: string): Promise<() => void> {
  if (seconds <= 0) return () => undefined;
  if (!asked) {
    asked = true;
    // Fragt nur beim ersten Mal, danach merkt sich das System die Antwort.
    await Notifications.requestPermissionsAsync().catch(() => undefined);
  }
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return () => undefined;
  const id = await Notifications.scheduleNotificationAsync({
    content: { title: 'Pause vorbei', body: next === '' ? 'Weiter geht’s.' : `Weiter: ${next}` },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
  });
  return () => {
    void Notifications.cancelScheduledNotificationAsync(id);
  };
}

const EXACT_HINT_KEY = 'pausentimer.hinweis-puenktlich';

/**
 * Ab Android 14 stellt die App ohne das Recht „Wecker & Erinnerungen“ nur
 * ungenaue Alarme. Das System darf sie um bis zu drei Viertel der Wartezeit
 * verschieben, bei 120 Sekunden Pause also um bis zu 90 Sekunden (#122).
 * True, wenn der Hinweis zum Freischalten erscheinen soll: nur unter Android,
 * mit erlaubten Mitteilungen, solange das Recht fehlt und der Hinweis nicht
 * ausgeblendet ist.
 */
export async function wantsExactRestHint(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const notifications = await Notifications.getPermissionsAsync();
    if (!notifications.granted) return false;
    const exact = await Notifications.getExactAlarmPermissionsAsync();
    if (exact.granted || !exact.canAskAgain) return false;
    return (await Storage.getItem(EXACT_HINT_KEY)) === null;
  } catch {
    return false;
  }
}

/** Öffnet die Systemseite „Wecker & Erinnerungen“. True, wenn danach erlaubt. */
export async function allowExactRest(): Promise<boolean> {
  const result = await Notifications.requestExactAlarmPermissionsAsync().catch(() => null);
  return result?.granted ?? false;
}

/** Blendet den Hinweis auf diesem Gerät dauerhaft aus. */
export async function hideExactRestHint(): Promise<void> {
  await Storage.setItem(EXACT_HINT_KEY, 'aus');
}
