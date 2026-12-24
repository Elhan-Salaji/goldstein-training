/**
 * Schmale Bildschirme und Überschriften (#209): Zahlenfelder und Titel bleiben
 * vollständig lesbar, jede Ansicht hat genau eine Überschrift erster Ordnung.
 */
import { expect, type Page, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

const LONG_NAME = 'E2E Kniebeuge mit Langhantel und Rücklagenmessung im Kraftdreikampfrahmen';

/** Sichtbare h1; verdeckte Ansichten im Stapel zählen nicht. */
const headings = (page: Page) =>
  page.locator('h1:visible').filter({ hasNot: page.locator('[aria-hidden="true"]') });

const clipped = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('input')]
      .filter((input) => input.checkVisibility() && input.scrollWidth > input.clientWidth)
      .map(
        (input) =>
          `${input.getAttribute('aria-label') ?? ''}: ${input.value} ` +
          `${String(input.scrollWidth)} > ${String(input.clientWidth)}`,
      ),
  );

test('Schmal: Satzfelder und Titel sind vollständig lesbar, Rückfrage mit Fokus', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Nora Schmal');
  await signIn(page, account);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: LONG_NAME } },
    exerciseType: 'weight_reps',
  });
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', {
    startedAt: new Date().toISOString(),
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: LONG_NAME,
    notes: '',
    startedAt: new Date().toISOString(),
    endedAt: null,
    exercises: [
      {
        exerciseId: exercise.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [
          { setType: 'normal', metrics: {}, completed: false },
          { setType: 'warmup', metrics: {}, completed: false },
        ],
      },
    ],
  });

  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`workout/${workout.id}`);
    for (const set of [1, 2]) {
      for (const [metric, value] of [
        ['kg', '222,25'],
        ['Wdh', '100'],
      ] as const) {
        const field = visible(
          page.getByLabel(`${metric} Satz ${String(set)} ${LONG_NAME}`, { exact: true }),
        );
        await field.fill(value);
        await field.blur();
      }
    }
    expect(await clipped(page)).toEqual([]);
    const title = visible(page.getByRole('heading', { level: 1, name: LONG_NAME }));
    // Nichts abgeschnitten: Der Inhalt ist nicht höher als sein Kasten.
    expect(await title.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
    await expect(headings(page)).toHaveCount(1);
  }

  const discard = visible(page.getByRole('button', { name: 'Workout verwerfen' }));
  await discard.click();
  await expect(
    visible(page.getByText('Das Workout und alle Sätze werden gelöscht.', { exact: false })),
  ).toBeFocused();
  await expect(visible(page.getByRole('button', { name: 'Behalten' }))).toBeInViewport();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(discard).toBeFocused();

  for (const path of [
    './',
    'verlauf',
    'community',
    'uebungen',
    'profil',
    'konto',
    'koerpermasse',
    'mein-trainer',
    'routinen',
    'statistik',
    'meilensteine',
    'lizenzen',
    `uebung/${exercise.id}`,
  ]) {
    await page.goto(path);
    await expect(headings(page), path).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      path,
    ).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('Anmeldung leer abgesendet: deutsche Meldung, genau eine Überschrift', async ({ page }) => {
  await page.goto('anmelden');
  await visible(page.getByRole('button', { name: 'Anmelden', exact: true })).click();
  await expect(visible(page.getByText('Bitte gib eine gültige E-Mail-Adresse ein.'))).toBeVisible();
  for (const path of ['anmelden', 'registrieren', 'passwort-vergessen']) {
    await page.goto(path);
    await expect(headings(page), path).toHaveCount(1);
  }
});
