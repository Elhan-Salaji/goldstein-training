/** Befunde der zweiten Design-Prüfung (#270): Anmeldung und Ladefehler. */
import { expect, type Page, type Route, test } from '@playwright/test';
import { call, confirmedAccount, signIn, visible } from './helpers.ts';

const OFFLINE = 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.';

/** Fehler des Servers, mit den CORS-Headern, sonst sähe die App nur „offline“. */
const broken = (route: Route) =>
  route.fulfill({
    status: 500,
    headers: {
      'access-control-allow-origin': 'http://localhost:8081',
      'access-control-allow-credentials': 'true',
    },
    json: { message: 'Testfehler.' },
  });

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
  const workouts = '**/workouts?limit=20';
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
