/** Befunde der zweiten Design-Prüfung (#270): Anmeldung und Ladefehler. */
import { expect, type Page, type Route, test } from '@playwright/test';
import { call, confirmedAccount, signIn, visible } from './helpers.ts';

const OFFLINE = 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.';

/** Fehler des Servers, mit den CORS-Headern, sonst sähe die App nur „offline“. */
const answer = (route: Route, status: number, json: unknown) =>
  route.fulfill({
    status,
    headers: {
      'access-control-allow-origin': 'http://localhost:8081',
      'access-control-allow-credentials': 'true',
    },
    json,
  });

const broken = (route: Route) => answer(route, 500, { message: 'Testfehler.' });

async function retry(page: Page): Promise<void> {
  await visible(page.getByRole('button', { name: 'Erneut versuchen' })).click();
}

test('Anmeldung verlinkt Datenschutz und Nutzungsbedingungen, auch bei 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('anmelden');
  for (const [name, path] of [
    ['Datenschutzerklärung', '/datenschutz'],
    ['Nutzungsbedingungen', '/nutzungsbedingungen'],
  ] as const) {
    await expect(visible(page.getByRole('link', { name }))).toHaveAttribute(
      'href',
      new RegExp(path),
    );
  }
  // Rechtstexte leiser: nebeneinander in einer Zeile, antippbar ab 44 px.
  const boxes = [];
  for (const name of ['Datenschutzerklärung', 'Nutzungsbedingungen']) {
    const box = await visible(page.getByRole('link', { name })).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    boxes.push(box);
  }
  expect(boxes[0]?.y).toBe(boxes[1]?.y);
  const wider = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wider).toBe(0);
});

test('Ladefehler in den Reitern und bei der Übung lassen sich erneut versuchen', async ({
  page,
}) => {
  await signIn(page, await confirmedAccount('Lea Ladefehler'));
  await expect(page).toHaveURL(/\/app\/$/);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Ladeübung' } },
    exerciseType: 'weight_reps',
  });
  const failed = visible(page.getByText('Testfehler.'));

  // Start
  await page.route('**/routines', broken);
  await page.goto('');
  await expect(failed).toBeVisible();
  await page.unroute('**/routines');
  await retry(page);
  await expect(visible(page.getByRole('heading', { name: 'Hallo Lea' }))).toBeVisible();
  await expect(page.getByText('Testfehler.')).toHaveCount(0);

  // Verlauf
  const workouts = /\/workouts\?limit=50&before=/;
  await page.route(workouts, broken);
  await page.goto('verlauf');
  await expect(failed).toBeVisible();
  await page.unroute(workouts);
  await retry(page);
  await expect(visible(page.getByText(/Noch keine abgeschlossenen Workouts/))).toBeVisible();

  // Community, ohne Netz: die verständliche Meldung.
  await page.route('**/profile', (route) => route.abort());
  await page.goto('community');
  await expect(visible(page.getByText(OFFLINE))).toBeVisible();
  await page.unroute('**/profile');
  await retry(page);
  await expect(visible(page.getByRole('button', { name: 'Profil anlegen' }))).toBeVisible();

  // Übung: Vollbild, deshalb zusätzlich „Zurück“.
  const detail = `**/exercises/${exercise.id}`;
  await page.route(detail, broken);
  await page.goto(`uebung/${exercise.id}`);
  await expect(failed).toBeVisible();
  await expect(visible(page.getByRole('button', { name: 'Zurück' }))).toBeVisible();
  await page.unroute(detail);
  await retry(page);
  await expect(visible(page.getByRole('heading', { name: 'E2E Ladeübung' }))).toBeVisible();
});

/** Eigene Übung eines frischen Kontos, angemeldet auf der Startseite. */
async function ownExercise(page: Page, person: string): Promise<string> {
  await signIn(page, await confirmedAccount(person));
  await expect(page).toHaveURL(/\/app\/$/);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Ladeübung' } },
    exerciseType: 'weight_reps',
  });
  return exercise.id;
}

test('Übung: Fällt nur die Statistik aus, gibt es einen neuen Versuch ohne Spinner', async ({
  page,
}) => {
  const id = await ownExercise(page, 'Stina Statistik');
  const stats = /\/stats\/exercises\//;
  const spinner = visible(page.getByLabel('Lädt'));
  for (const [fail, message] of [
    [broken, 'Testfehler.'],
    [(route: Route) => route.abort(), OFFLINE],
  ] as const) {
    await page.route(stats, fail);
    await page.goto(`uebung/${id}`);
    await expect(visible(page.getByText(message))).toBeVisible();
    await expect(page.getByLabel('Lädt').locator('visible=true')).toHaveCount(0);
    await visible(page.getByRole('tab', { name: 'Verlauf' })).click();
    await expect(page.getByLabel('Lädt').locator('visible=true')).toHaveCount(0);
    await page.unroute(stats);
    await retry(page);
    await expect(visible(page.getByText(/Noch keine Einheiten/))).toBeVisible();
    await expect(page.getByText(message)).toHaveCount(0);
    await expect(spinner).toHaveCount(0);
  }

  // Die Auswahl der Routine ist eine weitere Teilanfrage.
  const routines = /\/routines$/;
  await page.route(routines, broken);
  await visible(page.getByRole('button', { name: 'Zu Routine hinzufügen' })).click();
  await expect(visible(page.getByText('Testfehler.'))).toBeVisible();
  await page.unroute(routines);
  await retry(page);
  await expect(visible(page.getByText('Du hast noch keine Routine.'))).toBeVisible();
  await expect(page.getByText('Testfehler.')).toHaveCount(0);
});

test('Verlauf: Kalender und Monatssummen lassen sich einzeln neu laden', async ({ page }) => {
  await signIn(page, await confirmedAccount('Mona Monat'));
  await expect(page).toHaveURL(/\/app\/$/);
  const failed = visible(page.getByText('Testfehler.'));
  for (const [part, loaded] of [
    [/\/stats\/month\?/, 'Zur Statistik'],
    [/\/workouts\/calendar\?/, /0 Trainingstage/],
  ] as const) {
    await page.route(part, broken);
    await page.goto('verlauf');
    await expect(failed).toBeVisible();
    await page.unroute(part);
    await retry(page);
    await expect(visible(page.getByText(loaded))).toBeVisible();
    await expect(page.getByText('Testfehler.')).toHaveCount(0);
  }
});

test('Start mit widersprüchlichen Antworten behauptet nichts und lädt neu (#322)', async ({
  page,
}) => {
  await signIn(page, await confirmedAccount('Wanda Widerspruch'));
  await expect(page).toHaveURL(/\/app\/$/);
  const overview = /\/stats\/overview\?/;
  // Eine Serie, aber kein einziges Workout.
  await page.route(overview, (route) => answer(route, 200, { streakWeeks: 5 }));
  await page.goto('');
  await expect(
    visible(page.getByText('Deine Daten sind noch nicht vollständig geladen.')),
  ).toBeVisible();
  await expect(page.getByText('Du hast noch keine Routine.')).toHaveCount(0);
  await expect(page.getByText(/Serie 5 Wochen/)).toHaveCount(0);
  await page.unroute(overview);
  await retry(page);
  await expect(visible(page.getByText('Du hast noch keine Routine.'))).toBeVisible();
});

test('Workout: ein Chip für die Satzart, Fortschritt zählt Sätze', async ({ page }) => {
  const exerciseId = await ownExercise(page, 'Carla Chip');
  const startedAt = new Date().toISOString();
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  const set = { setType: 'normal', metrics: { weight_kg: 60, reps: 8 }, completed: false };
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Chips',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [{ exerciseId, supersetGroup: null, restSeconds: 90, notes: '', sets: [set, set] }],
  });
  await page.goto(`workout/${workout.id}`);

  await visible(page.getByRole('button', { name: 'Satzart: Normal' })).click();
  await visible(page.getByRole('radio', { name: 'Aufwärmen' })).click();
  await expect(visible(page.getByRole('button', { name: 'Satzart: Aufwärmen' }))).toBeVisible();

  await expect(visible(page.getByText('0 von 2 Sätzen'))).toBeVisible();
  await visible(
    page.getByRole('checkbox', { name: 'Satz 1 E2E Ladeübung erledigt, Aufwärmsatz' }),
  ).click();
  await expect(
    visible(page.getByRole('progressbar', { name: 'Fortschritt: 1 von 2 Sätzen' })),
  ).toBeVisible();
});

test('Diagrammachse bei 320 px: keine gleichen und keine überlappenden Beschriftungen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const id = await ownExercise(page, 'Anna Achse');
  const dates = ['2026-10-03', '2026-12-28', '2026-12-28', '2026-12-28'];
  await page.route(/\/stats\/exercises\//, (route) =>
    answer(route, 200, {
      exerciseId: id,
      name: 'E2E Ladeübung',
      exerciseType: 'weight_reps',
      records: [
        {
          type: 'most_reps',
          value: 8,
          achievedAt: '2026-12-28T17:00:00.000Z',
          workoutId: id,
        },
      ],
      series: dates.map((date, index) => ({
        workoutId: id,
        date,
        heaviestWeightKg: 60 + index,
        bestE1rmKg: 70 + index,
        maxReps: 8,
        volumeKg: 500,
      })),
      sessions: [{ workoutId: id, date: '2026-12-28', sets: [] }],
    }),
  );
  await page.goto(`uebung/${id}`);
  // Schmal: abgekürzt im Bild, ausgeschrieben für Screenreader.
  await expect(visible(page.getByText('Meiste Wdh.'))).toBeVisible();
  await expect(page.getByText('Meiste Wiederholungen')).toHaveCount(1);

  const chart = visible(page.getByRole('img', { name: /^Diagramm/ }));
  await expect(chart.locator('text').first()).toBeAttached();
  const axis = await chart.locator('text').evaluateAll((nodes) =>
    nodes
      .filter((node) => node.textContent.includes('.'))
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { text: node.textContent, left: box.left, right: box.right };
      })
      .sort((a, b) => a.left - b.left),
  );
  expect(axis.length).toBeGreaterThan(1);
  for (const [index, label] of axis.entries()) {
    const before = axis[index - 1];
    if (before === undefined) continue;
    expect(label.text).not.toBe(before.text);
    expect(label.left).toBeGreaterThan(before.right);
  }
});

test('Kacheln: Ein großes Volumen bricht nicht in der Einheit', async ({ page }) => {
  await signIn(page, await confirmedAccount('Gerd Groß'));
  await expect(page).toHaveURL(/\/app\/$/);
  await page.route(/\/stats\/overview\?/, (route) =>
    answer(route, 200, {
      range: '3m',
      workouts: 12,
      completedSets: 1234,
      volumeKg: 1_046_856,
      durationSeconds: 3600,
      streakWeeks: 3,
      weeks: [],
      muscles: [],
    }),
  );
  for (const width of [412, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('statistik');
    const value = visible(page.getByText(/1\.046\.856/));
    await expect(value).toBeVisible();
    const lines = await value.evaluate(
      (node) =>
        node.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(node).lineHeight),
    );
    expect(Math.round(lines), `Zeilen bei ${String(width)} px`).toBe(1);
  }
});
