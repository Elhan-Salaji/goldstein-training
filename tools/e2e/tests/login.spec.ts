import { expect, test } from '@playwright/test';
import { collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

test.describe('Anmeldung', () => {
  test('ohne Anmeldung geht es zur Anmeldung', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('');
    await expect(page).toHaveURL(/\/app\/anmelden$/);
    await expect(
      visible(page.getByRole('button', { name: 'Anmelden', exact: true })),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('falsches Passwort, dann richtig: Startseite mit Namen', async ({ page }) => {
    const errors = collectErrors(page);
    const account = await confirmedAccount('Lena Beispiel');
    await signIn(page, { ...account, password: `${account.password}x` });
    await expect(visible(page.getByText('E-Mail oder Passwort stimmt nicht.'))).toBeVisible();

    await signIn(page, account);
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(visible(page.getByRole('heading', { name: 'Hallo Lena' }))).toBeVisible();
    await expect(visible(page.getByText('Freies Training'))).toBeVisible();

    await visible(page.getByRole('tab', { name: /Profil/ })).click();
    await visible(page.getByText('Konto', { exact: true })).click();
    await visible(page.getByRole('button', { name: 'Abmelden', exact: true })).click();
    await expect(page).toHaveURL(/\/app\/anmelden$/);
    expect(errors).toEqual([]);
  });
});
