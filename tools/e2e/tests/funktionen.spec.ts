import { expect, test } from '@playwright/test';
import {
  call,
  collectErrors,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
} from './helpers.ts';

/** Körpermaße sind zum Start aus (#110), ein Admin schaltet sie ein und wieder aus. */
test('Funktionen: Körpermaße ein- und ausschalten', async ({ browser }) => {
  const nora = await confirmedAccount('Nora Nutzer');
  const ada = await confirmedAccount('Ada Schalter');
  grantRole(ada.email, 'admin');

  const adaPage = await (await browser.newContext()).newPage();
  const adaErrors = collectErrors(adaPage);
  await signIn(adaPage, ada);
  await expect(adaPage).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(adaPage, ada.password);
  await expect(adaPage).toHaveURL(/\/admin\/uebungen$/);
  const off = () => call(adaPage, 'PUT', '/admin/features/koerpermasse', { enabled: false });
  await off();

  const noraPage = await (await browser.newContext()).newPage();
  const noraErrors = collectErrors(noraPage);
  await signIn(noraPage, nora);
  await expect(noraPage).toHaveURL(/\/app\/$/);
  const entry = () => noraPage.getByRole('link', { name: /^Körpermaße/ });

  // Aus: kein Eintrag im Profil, der Screen sagt es direkt.
  await noraPage.goto('profil');
  await expect(visible(noraPage.getByText('Routinen'))).toBeVisible();
  await expect(entry()).toHaveCount(0);
  await noraPage.goto('koerpermasse');
  await expect(
    visible(noraPage.getByText('Körpermaße sind gerade nicht verfügbar.')),
  ).toBeVisible();

  try {
    await adaPage.goto('admin/funktionen');
    await expect(visible(adaPage.getByText('Körpermaße: aus'))).toBeVisible();
    await visible(adaPage.getByRole('button', { name: 'Einschalten' })).click();
    await expect(visible(adaPage.getByText('Körpermaße: an'))).toBeVisible();

    // Nach dem Neuladen holt die App /me mit dem neuen Stand.
    await noraPage.goto('profil');
    await visible(entry()).click();
    await expect(noraPage).toHaveURL(/\/koerpermasse$/);
    await visible(noraPage.getByRole('button', { name: 'Ich willige ein' })).click();

    // Löschen eines Werts fragt nach (#220).
    await visible(noraPage.getByLabel(/ heute$/)).fill('80,5');
    await visible(noraPage.getByRole('button', { name: 'Speichern' })).click();
    const remove = visible(noraPage.getByRole('button', { name: /^Wert vom .* löschen$/ }));
    const question = noraPage.getByText(/^Wert 80,5 vom .* löschen\?$/);
    await remove.click();
    await expect(visible(question)).toBeFocused();
    await visible(noraPage.getByRole('button', { name: 'Behalten' })).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await expect(visible(question)).toBeFocused();
    await noraPage.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(remove).toBeFocused();
    await remove.click();
    await visible(noraPage.getByRole('button', { name: 'Löschen', exact: true })).click();
    await expect(visible(noraPage.getByText('Noch keine Werte.'))).toBeVisible();
  } finally {
    await off();
  }

  await noraPage.goto('profil');
  await expect(visible(noraPage.getByText('Routinen'))).toBeVisible();
  await expect(entry()).toHaveCount(0);
  expect(adaErrors).toEqual([]);
  expect(noraErrors).toEqual([]);
});
