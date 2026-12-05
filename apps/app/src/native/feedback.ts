/**
 * Web: keine Vibration, keine Mitteilungen und kein Wach-Halten (siehe
 * feedback.native.ts). Die Wake-Lock-API wirft im Browser Fehler, wenn sie
 * nicht bereitsteht.
 */
export const useWorkoutAwake = (): void => undefined;
export const tapFeedback = (): void => undefined;
export const restOverFeedback = (): void => undefined;
export const scheduleRestEnd: (seconds: number, next: string) => Promise<() => void> = () =>
  Promise.resolve(() => undefined);
// Genaue Alarme betreffen nur Android, im Browser gibt es keinen Hinweis.
export const wantsExactRestHint = (): Promise<boolean> => Promise.resolve(false);
export const allowExactRest = (): Promise<boolean> => Promise.resolve(true);
export const hideExactRestHint = (): Promise<void> => Promise.resolve();
