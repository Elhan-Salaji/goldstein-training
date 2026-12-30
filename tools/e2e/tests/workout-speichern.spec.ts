/**
 * Ein Workout geht beim Speichern weder verloren noch wieder auf: langsames Netz,
 * Serverfehler, offline, Neuladen und eine verlorene Antwort aufs Beenden.
 */
import { expect, type Page, type Route, test } from '@playwright/test';
import { call, confirmClick, confirmedAccount, signIn, visible } from './helpers.ts';

interface Workout {
  endedAt: string | null;
  exercises: { sets: { completed: boolean; metrics: Record<string, number> }[] }[];
}

/** Angemeldet, mit laufendem Workout und einer Übung. */
async function startWorkout(page: Page) {
  const account = await confirmedAccount('Sina Speichert');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);
  const exercise = await call<{ name: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });
  await visible(page.getByRole('button', { name: 'Leeres Workout starten' })).click();
  await expect(page).toHaveURL(/\/app\/workout\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').at(-1) ?? '';
  await visible(page.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(page.getByLabel('Übung suchen', { exact: true })).fill('E2E Rudern');
  await visible(page.getByRole('button', { name: /^E2E Rudern/ })).click();

  const field = (label: string, set: number) =>
    visible(page.getByLabel(`${label} Satz ${String(set)} ${exercise.name}`, { exact: true }));
  const done = (set: number) =>
    visible(page.getByRole('checkbox', { name: `Satz ${String(set)} ${exercise.name} erledigt` }));
  await field('kg', 1).fill('60');
  await field('Wdh', 1).fill('8');
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  const server = () => call<Workout>(page, 'GET', `/workouts/${id}`);
  return { id, field, done, server };
}

/** Nur das Speichern stören, Lesen und Beenden bleiben. */
async function onSave(page: Page, id: string, handle: (route: Route) => Promise<void>) {
  await page.route(`**/workouts/${id}`, (route) =>
    route.request().method() === 'PUT' ? handle(route) : route.continue(),
  );
}

const broken = (route: Route) =>
  route.fulfill({
    status: 500,
    headers: {
      'access-control-allow-origin': new URL(route.request().headers()['origin'] ?? '').origin,
      'access-control-allow-credentials': 'true',
    },
    json: { error: 'Testfehler.' },
  });

test('Eingaben während eines langsamen Beendens öffnen das Workout nicht wieder', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await done(1).click();
  await visible(page.getByRole('button', { name: '+ Satz hinzufügen' })).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  const second = await done(2).boundingBox();
  if (second === null) throw new Error('Satz 2 nicht sichtbar');

  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes(`/workouts/${id}`)) {
      writes.push(request.method());
    }
  });
  await onSave(page, id, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  // Ein Stand, der noch gespeichert werden muss, dann sofort beenden.
  await field('kg', 2).fill('70');
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Trotzdem beenden' })));
  await page.waitForTimeout(300);
  // Gesperrt: Der Tipp auf den Haken von Satz 2 bewirkt nichts.
  await page.touchscreen.tap(second.x + second.width / 2, second.y + second.height / 2);
  await expect(done(2)).toHaveAttribute('aria-checked', 'false');

  await expect(page).toHaveURL(/zusammenfassung$/, { timeout: 15_000 });
  await page.waitForTimeout(4000);
  expect(writes.at(-1)).toBe('POST');
  const workout = await server();
  expect(workout.endedAt).not.toBeNull();
  expect(workout.exercises[0]?.sets.map((set) => set.completed)).toEqual([true, false]);
  expect(workout.exercises[0]?.sets[1]?.metrics['weight_kg']).toBe(70);
});

test('Während des Beendens zurück und wieder hinein: Es bleibt beendet', async ({ page }) => {
  const { id, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  await page.route(`**/workouts/${id}/finish`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue();
  });
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await page.waitForTimeout(300);
  await page.goBack();
  await visible(page.getByRole('button', { name: 'Fortsetzen' })).click();
  await expect(page).toHaveURL(/zusammenfassung$/, { timeout: 15_000 });
  expect((await server()).endedAt).not.toBeNull();
});

test('Minimieren bei Serverfehler bleibt auf der Seite; der Entwurf übersteht ein Neuladen', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await onSave(page, id, broken);
  await field('kg', 1).fill('99');
  await done(1).click();
  await visible(page.getByRole('button', { name: 'Workout minimieren' })).click();
  await expect(visible(page.getByText(/^Nicht minimiert:/))).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/workout/${id}$`));
  await expect(field('kg', 1)).toHaveValue('99');

  await page.reload();
  await expect(field('kg', 1)).toHaveValue('99');
  await expect(done(1)).toHaveAttribute('aria-checked', 'true');

  await page.unroute(`**/workouts/${id}`);
  await page.reload();
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'])
    .toBe(99);
  await visible(page.getByRole('button', { name: 'Workout minimieren' })).click();
  await expect(page).toHaveURL(/\/app\/$/);
});

test('Offline zurück und neu geladen: Die Eingaben werden nachgesendet', async ({ page }) => {
  const { id, field, done, server } = await startWorkout(page);
  await onSave(page, id, (route) => route.abort('internetdisconnected'));
  await field('kg', 1).fill('82,5');
  await done(1).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/$/);
  await page.reload();
  await page.unroute(`**/workouts/${id}`);
  await visible(page.getByRole('button', { name: 'Fortsetzen' })).click();
  await expect(field('kg', 1)).toHaveValue('82,5');
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0])
    .toMatchObject({ completed: true, metrics: { weight_kg: 82.5 } });
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain(
    `gt.workout-entwurf.${id}`,
  );
});

test('Geht die Antwort aufs Beenden verloren, öffnet keine Eingabe das Workout wieder', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  // Die API beendet, die App erfährt es nicht.
  await page.route(`**/workouts/${id}/finish`, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await expect(
    visible(page.getByText(/^(Keine Verbindung|Die API ist nicht erreichbar)/)),
  ).toBeVisible();
  await field('kg', 1).fill('61');
  await expect(page).toHaveURL(/zusammenfassung$/);
  expect((await server()).endedAt).not.toBeNull();
});

test('Anderswo beendet, hier noch Ungespeichertes: Es wird gesagt statt still verworfen', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  await onSave(page, id, broken);
  await field('kg', 1).fill('65');
  await call(page, 'POST', `/workouts/${id}/finish`, {});
  await page.reload();
  await expect(visible(page.getByText(/^Dieses Workout ist schon beendet\./))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Zur Zusammenfassung' })).click();
  await expect(page).toHaveURL(/zusammenfassung$/);
  expect((await server()).endedAt).not.toBeNull();
});
