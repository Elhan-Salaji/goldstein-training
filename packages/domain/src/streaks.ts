/**
 * Trainingsserie: Wochen in Folge (Montag bis Sonntag) mit mindestens einem
 * Workout. Die laufende Woche bricht die Serie nicht, solange sie nicht vorbei
 * ist. Tage kommen als lokales Datum 'JJJJ-MM-TT', damit Zeitzonen keine
 * Rolle spielen (die API rechnet in Europe/Berlin um).
 */

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(date: string): number {
  if (!DATE.test(date)) throw new Error(`Ungültiges Datum: ${date}`);
  const value = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(value)) throw new Error(`Ungültiges Datum: ${date}`);
  return Math.floor(value / DAY_MS);
}

/** Nummer der Woche ab Montag, 5. Januar 1970 (erster Montag nach dem Nullpunkt). */
function weekNumber(date: string): number {
  // Tag 0 (1. Januar 1970) war ein Donnerstag, +3 verschiebt den Start auf Montag.
  return Math.floor((dayNumber(date) + 3) / 7);
}

export function weeklyStreak(days: readonly string[], today: string): number {
  const weeks = new Set(days.map(weekNumber));
  const thisWeek = weekNumber(today);
  let week = weeks.has(thisWeek) ? thisWeek : thisWeek - 1;
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week--;
  }
  return streak;
}
