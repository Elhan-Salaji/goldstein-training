/**
 * Store-Screenshots mit Beispieldaten (#111): vier Wochen Training, eine
 * Routine, ein laufendes Workout und eine zweite Person für die Community.
 * Braucht die Übungen aus wger (WGER=1 in tools/e2e/scripts/ci.sh).
 */
import { mkdirSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { call, confirmedAccount, signIn, visible } from '../tests/helpers.ts';

interface Exercise {
  id: string;
  name: string;
  thumbnail: string | null;
  exerciseType: string;
}

const TAG = 86_400_000;

async function exercise(page: Page, name: string): Promise<Exercise> {
  const list = await call<{ items: Exercise[] }>(
    page,
    'GET',
    `/exercises?q=${encodeURIComponent(name)}&scope=global`,
  );
  // Übungen mit Bild bevorzugen, sonst zeigt die App leere Kästen.
  const withImage = list.items.filter(
    (item) => item.thumbnail !== null && item.exerciseType === 'weight_reps',
  );
  const found =
    withImage.find((item) => item.name === name) ??
    withImage[0] ??
    list.items.find((item) => item.name === name) ??
    list.items[0];
  if (found === undefined) throw new Error(`Übung fehlt: ${name}`);
  return found;
}

const sets = (weight: number, reps: number[], done = true) =>
  reps.map((count) => ({ metrics: { weight_kg: weight, reps: count }, completed: done }));

/** Abgeschlossenes Workout zu einem Zeitpunkt in der Vergangenheit. */
async function pastWorkout(
  page: Page,
  name: string,
  startedAt: Date,
  exercises: { exerciseId: string; sets: ReturnType<typeof sets> }[],
): Promise<string> {
  const started = await call<{ id: string }>(page, 'POST', '/workouts', {
    name,
    startedAt: startedAt.toISOString(),
  });
  const endedAt = new Date(startedAt.getTime() + 62 * 60_000).toISOString();
  await call(page, 'PUT', `/workouts/${started.id}`, {
    name,
    startedAt: startedAt.toISOString(),
    exercises,
  });
  await call(page, 'POST', `/workouts/${started.id}/finish`, { endedAt });
  return started.id;
}

test('Store-Screenshots', async ({ browser }, info) => {
  const folder = `../../reports/store/${info.project.name}`;
  mkdirSync(folder, { recursive: true });
  const shot = async (page: Page, file: string) => {
    // Animationen und Ladeanzeigen abklingen lassen.
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${folder}/${file}.png` });
  };

  const lena = await confirmedAccount('Lena Krämer');
  const tom = await confirmedAccount('Tom Berger');
  const page = await (await browser.newContext()).newPage();
  const tomPage = await (await browser.newContext()).newPage();
  await signIn(page, lena);
  await signIn(tomPage, tom);

  const bank = await exercise(page, 'Bankdrücken');
  const kniebeuge = await exercise(page, 'Kniebeuge');
  const rudern = await exercise(page, 'Rudern');
  const schulter = await exercise(page, 'Schulterdrücken');

  // Vier Wochen, dreimal pro Woche, mit steigenden Gewichten.
  const now = Date.now();
  for (let week = 0; week < 4; week += 1) {
    for (const [offset, plan] of [
      [0, 'Oberkörper'],
      [2, 'Beine'],
      [4, 'Ganzkörper'],
    ] as const) {
      const day = new Date(now - (27 - week * 7 - offset) * TAG);
      day.setHours(18, 0, 0, 0);
      const plus = week * 2.5;
      await pastWorkout(page, plan, day, [
        plan === 'Beine'
          ? { exerciseId: kniebeuge.id, sets: sets(70 + plus, [8, 8, 6]) }
          : { exerciseId: bank.id, sets: sets(55 + plus, [8, 8, 7]) },
        { exerciseId: rudern.id, sets: sets(50 + plus, [10, 10, 10]) },
        { exerciseId: schulter.id, sets: sets(30 + week, [10, 9, 8]) },
      ]);
    }
  }

  const upper = await call<{ id: string }>(page, 'POST', '/routines', {
    name: 'Oberkörper',
    exercises: [bank, rudern, schulter].map((item) => ({
      exerciseId: item.id,
      restSeconds: 120,
      sets: [8, 8, 8].map((reps) => ({ targetMetrics: { reps } })),
    })),
  });
  await call(page, 'POST', '/routines', {
    name: 'Beine',
    exercises: [{ exerciseId: kniebeuge.id, restSeconds: 150, sets: [{}, {}, {}] }],
  });

  // Community: Tom teilt öffentlich, Lena folgt, liked und kommentiert.
  // Nutzernamen sind eindeutig, der zweite Lauf (Android) nimmt andere.
  const iphone = info.project.name === 'iphone-6-9';
  await call(tomPage, 'PUT', '/profile', {
    username: iphone ? 'tom.trainiert' : 'tom.berger',
    displayName: 'Tom Berger',
    privacy: 'public',
  });
  await call(page, 'PUT', '/profile', {
    username: iphone ? 'lena.k' : 'lena.kraemer',
    displayName: 'Lena Krämer',
    privacy: 'followers',
  });
  const tomDay = new Date(now - TAG);
  tomDay.setHours(7, 30, 0, 0);
  const tomWorkout = await pastWorkout(tomPage, 'Push Day', tomDay, [
    { exerciseId: bank.id, sets: sets(90, [5, 5, 5, 4]) },
    { exerciseId: schulter.id, sets: sets(50, [8, 8, 7]) },
  ]);
  const tomProfile = await call<{ userId: string }>(tomPage, 'GET', '/profile');
  await call(page, 'POST', `/profiles/${tomProfile.userId}/follow`);
  await call(page, 'PUT', `/workouts/${tomWorkout}/like`);
  await call(page, 'POST', `/workouts/${tomWorkout}/comments`, { body: 'Starke 90 kg! 💪' });

  // Laufendes Workout aus der Routine, die ersten Sätze abgehakt.
  const active = await call<{ id: string }>(page, 'POST', '/workouts', { routineId: upper.id });
  await call(page, 'PUT', `/workouts/${active.id}`, {
    name: 'Oberkörper',
    startedAt: new Date(now - 25 * 60_000).toISOString(),
    exercises: [
      {
        exerciseId: bank.id,
        restSeconds: 120,
        sets: [...sets(65, [8, 8]), ...sets(65, [8], false)],
      },
      { exerciseId: rudern.id, restSeconds: 120, sets: sets(57.5, [10, 10, 10], false) },
      { exerciseId: schulter.id, restSeconds: 90, sets: sets(33, [10, 10, 10], false) },
    ],
  });

  await page.goto('./');
  await expect(visible(page.getByText('Lena', { exact: false }))).toBeVisible();
  await shot(page, '1-start');

  await page.goto(`workout/${active.id}`);
  await expect(visible(page.getByText('Bankdrücken', { exact: false }))).toBeVisible();
  await shot(page, '2-workout');

  await page.goto('verlauf');
  await expect(visible(page.getByText('Ganzkörper', { exact: false }))).toBeVisible();
  await shot(page, '3-verlauf');

  await page.goto('statistik');
  await page.waitForTimeout(800);
  await shot(page, '4-statistik');

  await page.goto(`uebung/${bank.id}`);
  await expect(visible(page.getByText('Bankdrücken', { exact: false }))).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, '5-uebung');

  await page.goto('community');
  await expect(visible(page.getByText('Push Day', { exact: false }))).toBeVisible();
  await shot(page, '6-community');

  await page.goto('routinen');
  await expect(visible(page.getByText('Beine', { exact: false }))).toBeVisible();
  await shot(page, '7-routinen');

  // Monatsüberblick im Verlauf (#144): Kacheln und Sätze pro Muskelgruppe oben im Bild.
  // Der volle Vormonat statt des laufenden, der am Monatsanfang fast leer ist.
  await page.goto('verlauf');
  await visible(page.getByRole('button', { name: 'Vorheriger Monat' })).click();
  const overview = visible(page.getByText('Monatsüberblick', { exact: true }));
  await expect(overview).toBeVisible();
  await expect(visible(page.getByText('Sätze pro Muskelgruppe', { exact: true }))).toBeVisible();
  await overview.evaluate((element) => {
    element.scrollIntoView({ block: 'start' });
  });
  await shot(page, '8-monatsueberblick');
});
