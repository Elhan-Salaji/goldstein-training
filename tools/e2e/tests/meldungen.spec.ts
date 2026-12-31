/**
 * Melden mit Begründung (Art. 16 DSA) und der Hinweis an den Autor, wenn der
 * Wortfilter greift (Art. 17 DSA).
 */
import { randomBytes } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  call,
  collectErrors,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
} from './helpers.ts';

const DETAILS = '<b>Kein Fett</b> siehe https://example.org/beleg\nZweite Zeile';
const FILTERED = /^Andere sehen hier \*\*\*\./;

const button = (page: Page, name: string) =>
  visible(page.getByRole('button', { name, exact: true }));

async function chooseReason(page: Page, menu: string, reason: string) {
  await button(page, menu).click();
  if (menu.startsWith('Weitere Aktionen')) {
    await button(page, menu.includes('Blockieren') ? 'Melden' : 'Workout melden').click();
  }
  await button(page, reason).click();
}

test('Melden mit Begründung, Zweitmeldung, zu lang; Filterhinweis nur beim Autor', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const suffix = randomBytes(3).toString('hex');
  const autor = await confirmedAccount('Arne Autor');
  const melder = await confirmedAccount('Mira Meldet');
  const admin = await confirmedAccount('Ada Admin');
  grantRole(admin.email, 'admin');

  // Autor: öffentliches Profil, Titel und Übung treffen den Wortfilter.
  const autorPage = await (await browser.newContext()).newPage();
  const errors = collectErrors(autorPage);
  await signIn(autorPage, autor);
  await expect(autorPage).toHaveURL(/\/app\/$/);
  await call(autorPage, 'PUT', '/profile', {
    username: `arne_${suffix}`,
    displayName: 'Arne Autor',
    privacy: 'public',
  });
  const exercise = await call<{ id: string }>(autorPage, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Arschgeige Rudern' } },
    exerciseType: 'weight_reps',
  });
  const started = await call<{ id: string; startedAt: string }>(autorPage, 'POST', '/workouts', {
    name: 'Arschgeige Zugtag',
  });
  await call(autorPage, 'PUT', `/workouts/${started.id}`, {
    name: 'Arschgeige Zugtag',
    startedAt: started.startedAt,
    exercises: [
      {
        exerciseId: exercise.id,
        sets: [{ metrics: { weight_kg: 40, reps: 10 }, completed: true }],
      },
    ],
  });
  await call(autorPage, 'POST', `/workouts/${started.id}/finish`, {});

  // Titel und Übung bekommen je einen Hinweis, mit echten Links.
  await autorPage.goto(`community/workout/${started.id}`);
  await expect(autorPage.getByText(FILTERED).filter({ visible: true })).toHaveCount(2);
  await expect(
    autorPage.getByRole('link', { name: 'info@goldsteinpt.de' }).first(),
  ).toHaveAttribute('href', 'mailto:info@goldsteinpt.de');
  await expect(
    autorPage.getByRole('link', { name: 'Nutzungsbedingungen' }).first(),
  ).toHaveAttribute('href', 'https://goldsteinpt.de/nutzungsbedingungen/');
  // SHOT:01-autor
  await autorPage.goto(`workout/${started.id}/zusammenfassung`);
  await expect(autorPage.getByText(FILTERED).filter({ visible: true })).toHaveCount(2);
  // SHOT:02-zusammenfassung

  // Andere sehen *** und keinen Hinweis.
  const melderPage = await (await browser.newContext()).newPage();
  await signIn(melderPage, melder);
  await expect(melderPage).toHaveURL(/\/app\/$/);
  await melderPage.goto(`community/workout/${started.id}`);
  await expect(visible(melderPage.getByRole('heading', { name: '***' }))).toBeVisible();
  await expect(melderPage.getByText(FILTERED)).toHaveCount(0);

  // Rechtswidriger Inhalt, mit zu langer Begründung: Fehler am Feld, Eingabe bleibt.
  await chooseReason(melderPage, 'Weitere Aktionen: Melden', 'Rechtswidriger Inhalt');
  const field = visible(
    melderPage.getByLabel('Was ist daran rechtswidrig? (freiwillig)', { exact: true }),
  );
  await expect(field).toBeFocused();
  await expect(visible(melderPage.getByText(/^Bitte keine persönlichen Daten/))).toBeVisible();
  // SHOT:03-melden
  const long = 'x'.repeat(1001);
  await field.fill(long);
  await button(melderPage, 'Meldung absenden').click();
  await expect(visible(melderPage.getByText('Höchstens 1000 Zeichen.'))).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(long);
  // SHOT:04-zu-lang
  await field.fill(DETAILS);
  await button(melderPage, 'Meldung absenden').click();
  const receipt = visible(
    melderPage.getByText(/^Meldung eingegangen am .+ um \d\d:\d\d Uhr\./).first(),
  );
  await expect(receipt).toBeVisible();
  await expect(button(melderPage, 'Schließen')).toBeFocused();
  // SHOT:05-eingegangen
  await melderPage.keyboard.press('Enter');
  await expect(melderPage.getByRole('dialog')).toHaveCount(0);

  // Dasselbe noch einmal mit Neuem: ergänzt.
  await chooseReason(melderPage, 'Weitere Aktionen: Melden', 'Beleidigend');
  await visible(melderPage.getByLabel('Begründung (freiwillig)', { exact: true })).fill('Nachtrag');
  await button(melderPage, 'Meldung absenden').click();
  await expect(visible(melderPage.getByText(/Wir haben deine Meldung ergänzt\./))).toBeVisible();
  // SHOT:06-ergaenzt
  await button(melderPage, 'Schließen').click();

  // Ohne Begründung, am Profil.
  const userId = (await call<{ userId: string }>(autorPage, 'GET', '/profile')).userId;
  await melderPage.goto(`community/person/${userId}`);
  await chooseReason(melderPage, 'Weitere Aktionen: Melden, Blockieren', 'Spam oder Werbung');
  await button(melderPage, 'Meldung absenden').click();
  await expect(receipt).toBeVisible();

  // Admin: Text mit Zeilenumbruch, ohne Wirkung als HTML oder Link.
  const adminPage = await (await browser.newContext()).newPage();
  await signIn(adminPage, admin);
  await expect(adminPage).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(adminPage, admin.password);
  await expect(adminPage).toHaveURL(/\/admin\/uebungen$/);
  await button(adminPage, 'Meldungen').click();
  const details = visible(adminPage.getByText('<b>Kein Fett</b>', { exact: false }));
  await expect(details).toContainText(DETAILS, { useInnerText: true });
  await expect(visible(adminPage.getByText('Angabe des Meldenden:').first())).toBeVisible();
  await expect(adminPage.locator('b', { hasText: 'Kein Fett' })).toHaveCount(0);
  await expect(adminPage.locator('a[href*="/beleg"]')).toHaveCount(0);
  // SHOT:07-admin

  // Keine offenen Meldungen zurücklassen: moderation.spec.ts erwartet eine leere Liste.
  const open = await call<{ id: string; targetUser: { userId: string } | null }[]>(
    adminPage,
    'GET',
    '/admin/reports?status=open',
  );
  for (const report of open.filter((entry) => entry.targetUser?.userId === userId)) {
    await call(adminPage, 'POST', `/admin/reports/${report.id}/decision`, { decision: 'dismiss' });
  }

  expect(errors).toEqual([]);
});
