/** Kontoname ändern und Hinweise rund um Registrierung und Passwort (#250). */
import { expect, type Page, test } from '@playwright/test';
import { collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

const HINT = 'Wir schicken höchstens drei solche Mails pro Stunde. Schau auch im Spam-Ordner nach.';
const RULE = 'Nach einem Punkt bitte ein Leerzeichen.';

/** Die API lehnt ab, als wäre ihre Regel strenger als die im Formular. */
async function refuseName(page: Page, path: string): Promise<void> {
  await page.route(path, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({
      status: 400,
      headers: {
        'access-control-allow-origin': 'http://localhost:8081',
        'access-control-allow-credentials': 'true',
      },
      json: { code: 'INVALID_NAME', message: `Meldung der API. ${RULE}` },
    });
  });
}

/** Feldfehler: am Feld verknüpft, das Feld hat den Fokus. */
async function expectNameError(page: Page, text: string): Promise<void> {
  const field = visible(page.getByLabel('Name', { exact: true }));
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(new RegExp(text));
  await expect(field).toBeFocused();
}

test('Kontoname ändern, Feldfehler und alten Namen korrigieren', async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page, await confirmedAccount('Nina Name'));
  const updates: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/update-user')) {
      updates.push(request.postData() ?? '');
    }
  });
  const field = visible(page.getByLabel('Name', { exact: true }));
  const save = visible(page.getByRole('button', { name: 'Speichern' }));
  const saved = visible(page.getByText('Dein Name ist gespeichert.'));

  await page.goto('konto');
  await expect(field).toHaveValue('Nina Name');
  await field.fill('  Nina Neu  ');
  await save.click();
  await expect(saved).toBeVisible();
  await expect(save).toBeFocused();
  await expect(visible(page.getByText(/^Nina Neu · /))).toBeVisible();
  expect(updates).toEqual(['{"name":"Nina Neu"}']);
  await page.reload();
  await expect(field).toHaveValue('Nina Neu');

  // Ungültig: Meldung des Schemas am Feld, nichts geht an die API.
  await field.fill('Nina.Neu');
  await save.click();
  await expectNameError(page, RULE);
  await expect(saved).toHaveCount(0);
  await field.fill('');
  await save.click();
  await expectNameError(page, 'Bitte gib einen Namen ein.');
  expect(updates).toHaveLength(1);

  // Fehler der API stehen ebenfalls am Feld.
  await refuseName(page, '**/api/auth/update-user');
  await field.fill('Nina Nein');
  await save.click();
  await expectNameError(page, 'Meldung der API.');
  await page.unroute('**/api/auth/update-user');

  // Konto mit einem Namen von früher, den die Regel heute ablehnt.
  await page.route('**/me', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...((await response.json()) as object), name: 'Nina.Alt' },
    });
  });
  await page.reload();
  await expect(field).toHaveValue('Nina.Alt');
  await save.click();
  await expectNameError(page, RULE);
  await page.unroute('**/me');
  await field.fill('Nina. Alt');
  await save.click();
  await expect(saved).toBeVisible();
  await expect(visible(page.getByText(/^Nina\. Alt · /))).toBeVisible();

  expect(errors.filter((error) => !/status of 400\b/.test(error))).toEqual([]);
});

test('Registrierung und Passwort vergessen: Namensfehler am Feld, Hinweis zu den Mails', async ({
  page,
}) => {
  await page.goto('registrieren');
  const name = visible(page.getByLabel('Name', { exact: true }));
  const submit = visible(page.getByRole('button', { name: 'Konto anlegen' }));
  const email = `e2e-hinweis-${String(Date.now())}@example.org`;
  await expect(name).toHaveAttribute('maxlength', '60');
  await name.fill('Rita.Regel');
  await visible(page.getByLabel('E-Mail', { exact: true })).fill(email);
  await visible(page.getByLabel(/^Passwort \(/)).fill('e2e-ein-langer-satz-4711');
  await visible(page.getByLabel('Passwort wiederholen', { exact: true })).fill(
    'e2e-ein-langer-satz-4711',
  );
  await submit.click();
  await expectNameError(page, RULE);
  await expect(page.getByText(HINT)).toHaveCount(0);

  await refuseName(page, '**/api/auth/sign-up/email');
  await name.fill('Rita Regel');
  await submit.click();
  await expectNameError(page, 'Meldung der API.');
  await page.unroute('**/api/auth/sign-up/email');

  await submit.click();
  await expect(visible(page.getByText(HINT))).toBeVisible();

  // Auch für eine Adresse ohne Konto: Der Hinweis verrät nichts.
  await page.goto('passwort-vergessen');
  await visible(page.getByLabel('E-Mail', { exact: true })).fill(`niemand-${email}`);
  await visible(page.getByRole('button', { name: 'Link schicken' })).click();
  await expect(visible(page.getByText(HINT))).toBeVisible();
});
