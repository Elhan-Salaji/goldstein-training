import { expect, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

test('Workout loggen: leer starten, Übung hinzufügen, Sätze abhaken, abschließen', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Tom Beispiel');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);

  // Eigene Übung: In der CI gibt es keinen wger-Import.
  const exercise = await call<{ id: string; name: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Bankdrücken' } },
    exerciseType: 'weight_reps',
  });

  await visible(page.getByRole('button', { name: 'Leeres Workout starten' })).click();
  await expect(page).toHaveURL(/\/app\/workout\/[0-9a-f-]{36}$/);
  await visible(page.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(page.getByLabel('Übung suchen', { exact: true })).fill('E2E Bank');
  await visible(page.getByRole('button', { name: /^E2E Bankdrücken/ })).click();

  const weight = (set: number) =>
    visible(page.getByLabel(`kg Satz ${String(set)} ${exercise.name}`, { exact: true }));
  const reps = (set: number) =>
    visible(page.getByLabel(`Wdh Satz ${String(set)} ${exercise.name}`, { exact: true }));
  const done = (set: number) =>
    visible(page.getByRole('checkbox', { name: `Satz ${String(set)} ${exercise.name} erledigt` }));

  // Ohne Wiederholungen lässt sich der Satz nicht abhaken.
  await weight(1).fill('60');
  await done(1).click();
  await expect(visible(page.getByText('Bitte Wdh eintragen.'))).toBeVisible();
  await reps(1).fill('8');
  await done(1).click();
  await expect(done(1)).toHaveAttribute('aria-checked', 'true');
  await expect(visible(page.getByRole('timer'))).toBeVisible();

  await visible(page.getByRole('button', { name: '+ Satz hinzufügen' })).click();
  await weight(2).fill('62,5');
  await visible(page.getByRole('button', { name: /^Satz 2 abhaken/ })).click();
  await expect(done(2)).toHaveAttribute('aria-checked', 'true');
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();

  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await expect(page).toHaveURL(/zusammenfassung$/);
  await expect(visible(page.getByText('Workout geschafft'))).toBeVisible();
  await expect(visible(page.getByText('2 Sätze: 60 × 8 · 62,5 × 8'))).toBeVisible();
  await expect(visible(page.getByText('980 kg'))).toBeVisible();

  await visible(page.getByRole('button', { name: 'Zur Startseite' })).click();
  await expect(visible(page.getByText('Neuer Rekord', { exact: false }))).toBeVisible();
  expect(errors).toEqual([]);
});
