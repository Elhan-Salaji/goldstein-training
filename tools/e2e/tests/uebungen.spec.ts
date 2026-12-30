import { expect, test } from '@playwright/test';
import { collectErrors, confirmedAccount, signIn, visible, confirmClick } from './helpers.ts';

// In der CI gibt es keinen wger-Import. Die Muskeln ab ID 101 kommen aus Migration 0034.

test('Eigene Übung anlegen, bearbeiten und löschen (#143)', async ({ page }) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Ole Eigen');
  await signIn(page, account);
  await page.goto('uebungen');
  await visible(page.getByRole('button', { name: 'Übung erstellen' })).click();

  await visible(page.getByLabel('Übungsname', { exact: true })).fill('E2E Seitheben am Kabel');
  await visible(page.getByRole('button', { name: 'Übung speichern' })).click();
  await expect(visible(page.getByText('Bitte wähle den Hauptmuskel.'))).toBeVisible();

  await visible(page.getByRole('button', { name: 'Hauptmuskel: Wählen' })).click();
  await visible(page.getByRole('radio', { name: 'Seitliche Schulter' })).click();
  await visible(page.getByRole('button', { name: 'Hilfsmuskeln: Wählen (optional)' })).click();
  // Der Hauptmuskel ist hier nicht wählbar.
  await expect(
    visible(page.getByRole('checkbox', { name: 'Seitliche Schulter (Hauptmuskel)' })),
  ).toBeDisabled();
  await visible(page.getByRole('checkbox', { name: 'Hintere Schulter' })).click();
  await visible(page.getByRole('checkbox', { name: 'Oberer Rücken' })).click();
  await visible(page.getByRole('button', { name: 'Fertig' })).click();
  await expect(
    visible(page.getByRole('button', { name: 'Hilfsmuskeln: Hintere Schulter, Oberer Rücken' })),
  ).toBeVisible();
  await visible(page.getByRole('button', { name: 'Übung speichern' })).click();

  await expect(page).toHaveURL(/\/uebung\/[0-9a-f-]{36}$/);
  await expect(
    visible(page.getByRole('heading', { name: 'E2E Seitheben am Kabel' })),
  ).toBeVisible();
  await visible(page.getByRole('tab', { name: 'Anleitung' })).click();
  await expect(visible(page.getByText('Hauptmuskel: Seitliche Schulter'))).toBeVisible();
  await expect(
    visible(page.getByText('Hilfsmuskeln: Hintere Schulter, Oberer Rücken')),
  ).toBeVisible();

  // Bearbeiten: Name ändern, die Seite lädt danach neu.
  await visible(page.getByRole('button', { name: 'Optionen für die Übung' })).click();
  await visible(page.getByRole('button', { name: 'Bearbeiten' })).click();
  await visible(page.getByLabel('Übungsname', { exact: true })).fill('E2E Seitheben einarmig');
  await visible(page.getByRole('button', { name: 'Änderungen speichern' })).click();
  await expect(
    visible(page.getByRole('heading', { name: 'E2E Seitheben einarmig' })),
  ).toBeVisible();

  // Löschen mit Rückfrage, danach zurück zur Liste.
  await visible(page.getByRole('button', { name: 'Optionen für die Übung' })).click();
  await visible(page.getByRole('button', { name: 'Löschen' })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Übung löschen' })));
  await expect(page).toHaveURL(/\/uebungen$/);
  expect(errors).toEqual([]);
});

test('Eigene Übung im Workout anlegen, sie landet gleich im Workout (#143)', async ({ page }) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Pia Picker');
  await signIn(page, account);
  await visible(page.getByRole('button', { name: 'Leeres Workout starten' })).click();
  await visible(page.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(page.getByRole('button', { name: 'Eigene Übung erstellen' })).click();
  await visible(page.getByLabel('Übungsname', { exact: true })).fill('E2E Adduktorenmaschine');
  await visible(page.getByRole('button', { name: 'Hauptmuskel: Wählen' })).click();
  await visible(page.getByRole('radio', { name: 'Adduktoren' })).click();
  await visible(page.getByRole('button', { name: 'Übung speichern' })).click();
  await expect(
    visible(page.getByRole('heading', { name: 'E2E Adduktorenmaschine', level: 2 })),
  ).toBeVisible();
  await expect(visible(page.getByLabel('kg Satz 1 E2E Adduktorenmaschine'))).toBeVisible();
  expect(errors).toEqual([]);
});
