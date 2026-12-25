import { expect, test } from '@playwright/test';
import {
  call,
  collectErrors,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
  confirmClick,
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
    const save = visible(noraPage.getByRole('button', { name: 'Speichern' }));
    for (const value of ['80,5', '81,5']) {
      await visible(noraPage.getByLabel(/ heute$/)).fill(value);
      await save.click();
      await expect(visible(noraPage.getByText(new RegExp(`: ${value}$`)))).toBeVisible();
    }
    const remove = (value: string) =>
      visible(noraPage.getByRole('button', { name: new RegExp(`^Wert ${value} vom .* löschen$`) }));
    const question = (value: string) =>
      noraPage.getByText(new RegExp(`^Wert ${value} vom .* löschen\\?$`));
    await remove('80,5').click();
    await expect(visible(question('80,5'))).toBeFocused();
    await visible(noraPage.getByRole('button', { name: 'Behalten' })).click();
    await expect(remove('80,5')).toBeFocused();

    // Zweite Zeile bei offener Rückfrage: neue Frage mit Fokus, Escape schließt.
    await remove('81,5').click();
    await expect(visible(question('81,5'))).toBeFocused();
    await remove('80,5').click();
    await expect(visible(question('80,5'))).toBeFocused();
    await expect(visible(question('80,5'))).toBeInViewport();
    await expect(question('81,5')).toHaveCount(0);
    await noraPage.keyboard.press('Escape');
    await expect(question('80,5')).toHaveCount(0);
    await expect(remove('80,5')).toBeFocused();

    // Viele Werte: Die Rückfrage rückt ins Bild, auch von der letzten Zeile aus.
    for (let index = 0; index < 20; index += 1) {
      await call(noraPage, 'POST', '/body-measurements', {
        metricKey: 'body_weight_kg',
        value: 100 + index,
        measuredAt: new Date(Date.now() - (index + 1) * 86_400_000).toISOString(),
      });
    }
    await noraPage.reload();
    await remove('119').click();
    await expect(visible(question('119'))).toBeFocused();
    await expect(visible(question('119'))).toBeInViewport();
    await remove('118').click();
    await expect(visible(question('118'))).toBeFocused();
    await expect(visible(question('118'))).toBeInViewport();

    // Nach dem Bestätigen liegt der Fokus auf der Nachbarzeile, beim letzten Wert auf „Speichern“.
    const confirm = visible(noraPage.getByRole('button', { name: 'Löschen', exact: true }));
    await confirmClick(confirm);
    await expect(remove('119')).toBeFocused();
    await expect(remove('118')).toHaveCount(0);
    const values = await call<{ id: string; value: number }[]>(
      noraPage,
      'GET',
      '/body-measurements',
    );
    for (const entry of values.filter((entry) => entry.value !== 81.5)) {
      await call(noraPage, 'DELETE', `/body-measurements/${entry.id}`);
    }
    await noraPage.reload();
    await remove('81,5').click();
    await expect(visible(question('81,5'))).toBeFocused();
    await confirmClick(confirm);
    await expect(visible(noraPage.getByText('Noch keine Werte.'))).toBeVisible();
    await expect(save).toBeFocused();

    // Funktion aus: Ohne „Speichern“ geht der Fokus nach dem letzten Wert auf die Überschrift.
    await visible(noraPage.getByLabel(/ heute$/)).fill('80,5');
    await save.click();
    await expect(visible(noraPage.getByText(/: 80,5$/))).toBeVisible();
    await off();
    await noraPage.reload();
    await remove('80,5').click();
    await expect(visible(question('80,5'))).toBeFocused();
    await confirmClick(confirm);
    await expect(visible(noraPage.getByText('Noch keine Werte.'))).toBeVisible();
    await expect(
      visible(noraPage.getByRole('heading', { name: 'Körpermaße', level: 1 })),
    ).toBeFocused();
  } finally {
    await off();
  }

  await noraPage.goto('profil');
  await expect(visible(noraPage.getByText('Routinen'))).toBeVisible();
  await expect(entry()).toHaveCount(0);
  expect(adaErrors).toEqual([]);
  expect(noraErrors).toEqual([]);
});
