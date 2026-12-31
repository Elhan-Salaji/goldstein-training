import { expect, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

const berlinMonth = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
  }).format(date);

test('Verlauf bleibt beim gewählten Monat, auch wenn eine alte Antwort spät kommt (#165)', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Mona Monat');
  await signIn(page, account);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });

  // Ein Workout im Vormonat, im laufenden Monat keins.
  const current = berlinMonth(new Date());
  const [year, month] = current.split('-').map(Number) as [number, number];
  const previous =
    month === 1
      ? `${String(year - 1)}-12`
      : `${String(year)}-${String(month - 1).padStart(2, '0')}`;
  const startedAt = `${previous}-15T10:00:00.000Z`;
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Rücken',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [
      {
        exerciseId: exercise.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [{ setType: 'normal', metrics: { weight_kg: 60, reps: 10 }, completed: true }],
      },
    ],
  });
  await call(page, 'POST', `/workouts/${workout.id}/finish`, {
    endedAt: `${previous}-15T11:00:00.000Z`,
  });

  // Die Antwort für den laufenden Monat kommt absichtlich spät.
  await page.route(
    (url) => url.pathname.endsWith('/stats/month') && url.searchParams.get('month') === current,
    async (route) => {
      await new Promise((done) => setTimeout(done, 2000));
      await route.continue();
    },
  );
  const late = page.waitForResponse((response) =>
    response.url().includes(`/stats/month?month=${current}`),
  );
  // Im Verlauf: eine Zeile Summen und darunter nur die Einheiten des gewählten Monats.
  await page.goto('verlauf');
  await visible(page.getByRole('button', { name: 'Vorheriger Monat' })).click();
  const line = visible(page.getByText(/1 Workout · .*600.kg · 1 Satz/));
  await expect(line).toBeVisible();

  // Jetzt kommt die späte Antwort. Sie darf den Vormonat nicht mehr ersetzen.
  await late;
  await page.waitForTimeout(500);
  await expect(line).toBeVisible();
  await expect(visible(page.getByRole('link', { name: /Rücken/ }))).toBeVisible();
  // Aus dem Verlauf geöffnet: kein fester Abschluss, zurück führt der Pfeil.
  await visible(page.getByRole('link', { name: /Rücken/ })).click();
  await expect(visible(page.getByRole('button', { name: 'Zur Startseite' }))).toBeVisible();
  await expect(visible(page.getByRole('button', { name: 'Fertig' }))).toHaveCount(0);
  await page.goBack();
  // Ein leerer Monat führt zurück zum jüngsten mit Workouts.
  await visible(page.getByRole('button', { name: 'Vorheriger Monat' })).click();
  await visible(page.getByRole('button', { name: 'Vorheriger Monat' })).click();
  await visible(page.getByRole('button', { name: 'Zum letzten Workout' })).click();
  await expect(visible(page.getByRole('link', { name: /Beine|Rücken|Brust/ }))).toBeVisible();
  await visible(page.getByRole('link', { name: 'Zur Statistik' })).click();
  await expect(page).toHaveURL(/statistik$/);
  expect(errors).toEqual([]);
});
