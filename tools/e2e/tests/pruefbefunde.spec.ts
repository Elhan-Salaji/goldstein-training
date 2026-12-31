/** Befunde aus den Prüfungen im laufenden Workout (#255). */
import { expect, type Page, test } from '@playwright/test';
import { call, confirmedAccount, signIn, visible } from './helpers.ts';

const set = (metrics: object, completed: boolean) => ({ setType: 'normal', metrics, completed });

async function workoutWith(page: Page, account: string, sets: unknown[]) {
  await signIn(page, await confirmedAccount(account));
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Befund' } },
    exerciseType: 'weight_reps',
  });
  const startedAt = new Date().toISOString();
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Befund',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [{ exerciseId: exercise.id, restSeconds: 90, notes: '', sets }],
  });
  return workout.id;
}

const filled = set({ weight_kg: 60, reps: 8 }, true);
const announcer = (page: Page) => page.getByTestId('announcer');

test('Nach der Übungswahl bleibt der Fokus, sofortiges Tippen geht nicht verloren', async ({
  page,
}) => {
  const id = await workoutWith(page, 'Frida Fokus', [filled]);
  await call(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Zusatz' } },
    exerciseType: 'weight_reps',
  });
  await page.goto(`workout/${id}`);
  const add = visible(page.getByRole('button', { name: '+ Übung hinzufügen' }));
  const choose = async () => {
    await add.click();
    await visible(page.getByLabel('Übung suchen', { exact: true })).fill('E2E Zusatz');
    // Nur in der Auswahl: Im Workout heißt auch ein Button nach der Übung.
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /E2E Zusatz/ })
      .press('Enter');
  };

  await choose();
  const menu = page.getByRole('button', { name: 'Optionen für E2E Zusatz' }).last();
  await expect(menu).toBeFocused();

  await choose();
  // Gleich ins Feld der eben angelegten Übung, noch während die Auswahl schließt.
  const fields = page.getByLabel('kg Satz 1 E2E Zusatz');
  await expect(fields).toHaveCount(2);
  const field = fields.last();
  await field.click();
  await page.keyboard.type('80');
  await page.waitForTimeout(600);
  await expect(field).toHaveValue('80');
  await expect(field).toBeFocused();
});

test('Ohne Werte vom letzten Mal steht keine leere Zeile', async ({ page }) => {
  const id = await workoutWith(page, 'Leo Letztes', [filled]);
  await page.route(`**/workouts/${id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as { exercises: { previousSets: unknown[] }[] };
    for (const exercise of body.exercises) {
      exercise.previousSets = [{ setType: 'normal', metrics: {} }];
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(`workout/${id}`);
  await expect(visible(page.getByRole('heading', { name: 'E2E Befund' }))).toBeVisible();
  await expect(page.getByText(/Letztes Mal:/)).toHaveCount(0);
});

test('Speicherfehler beim Beenden: Workout bleibt offen, erneut möglich', async ({ page }) => {
  const id = await workoutWith(page, 'Sara Speicher', [filled]);
  const finished: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/finish')) finished.push(request.method());
  });
  await page.goto(`workout/${id}`);
  await page.route(`**/workouts/${id}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    await route.abort();
  });
  const finish = visible(page.getByRole('button', { name: 'Fertig', exact: true }));
  const message = visible(page.getByText(/^Noch nicht beendet:/));
  await finish.click();
  await expect(message).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`workout/${id}$`));
  expect(finished).toEqual([]);
  // Noch einmal derselbe Fehler: Er wird auch im Web angesagt.
  await finish.click();
  await expect(announcer(page)).toHaveText(/^Noch nicht beendet:/);

  await page.unroute(`**/workouts/${id}`);
  await finish.click();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
});

test('„Letzten Satz entfernen“ lässt sich rückgängig machen', async ({ page }) => {
  const id = await workoutWith(page, 'Uwe Undo', [filled, set({ weight_kg: 62.5, reps: 5 }, true)]);
  await page.goto(`workout/${id}`);
  const weight = visible(page.getByLabel('kg Satz 2 E2E Befund'));
  await expect(weight).toHaveValue('62,5');
  await visible(page.getByRole('button', { name: 'Optionen für E2E Befund' })).press('Enter');
  await visible(page.getByRole('button', { name: 'Letzten Satz entfernen' })).press('Enter');
  await expect(weight).toHaveCount(0);
  await expect(announcer(page)).toHaveText('Satz 2 E2E Befund entfernt. Rückgängig ist möglich.');
  await visible(page.getByRole('button', { name: /^Rückgängig: Satz 2/ })).click();
  await expect(weight).toHaveValue('62,5');
  await expect(announcer(page)).toHaveText('Satz 2 E2E Befund wiederhergestellt.');
  await expect(
    visible(page.getByRole('button', { name: 'Optionen für E2E Befund' })),
  ).toBeFocused();
  // Auch gespeichert.
  await expect
    .poll(async () => {
      const saved = await call<{ exercises: { sets: unknown[] }[] }>(
        page,
        'GET',
        `/workouts/${id}`,
      );
      return saved.exercises[0]?.sets.length;
    })
    .toBe(2);
});
