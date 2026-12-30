/** Befunde zu Community, Moderation und Konto (#278). */
import { randomBytes } from 'node:crypto';
import { type Browser, expect, type Locator, type Page, type Route, test } from '@playwright/test';
import {
  call,
  confirmClick,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
} from './helpers.ts';

const FILTERED = 'Dieser Kommentar enthält ein unzulässiges Wort.';

const answer = (route: Route, status: number, json: unknown) =>
  route.fulfill({
    status,
    headers: {
      'access-control-allow-origin': 'http://localhost:8081',
      'access-control-allow-credentials': 'true',
    },
    json,
  });

/** Mit Tab bis zum Ziel, wie ohne Maus. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await target.waitFor();
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  throw new Error('Mit Tab nicht erreichbar');
}

interface Member {
  page: Page;
  userId: string;
  workoutId: string;
}

/** Öffentliches Profil mit einem abgeschlossenen Workout. */
async function member(browser: Browser, name: string): Promise<Member> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, await confirmedAccount(name));
  await expect(page).toHaveURL(/\/app\/$/);
  const profile = await call<{ userId: string }>(page, 'PUT', '/profile', {
    username: `u_${randomBytes(4).toString('hex')}`,
    displayName: name,
    privacy: 'public',
  });
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });
  const started = await call<{ id: string; startedAt: string }>(page, 'POST', '/workouts', {
    name: `Zug von ${name}`,
  });
  await call(page, 'PUT', `/workouts/${started.id}`, {
    name: `Zug von ${name}`,
    startedAt: started.startedAt,
    exercises: [
      {
        exerciseId: exercise.id,
        sets: [{ metrics: { weight_kg: 40, reps: 10 }, completed: true }],
      },
    ],
  });
  await call(page, 'POST', `/workouts/${started.id}/finish`, {});
  return { page, userId: profile.userId, workoutId: started.id };
}

test('Kommentar: Fehler am Feld, Meldung sichtbar, vom Autor zum Blockieren', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const other = await member(browser, 'Kim Kommentar');
  const me = await member(browser, 'Lou Leser');
  const { page } = me;
  await call(other.page, 'POST', `/workouts/${me.workoutId}/comments`, { body: 'Na ja.' });
  await page.setViewportSize({ width: 320, height: 568 });

  await page.goto(`community/workout/${me.workoutId}`);
  const field = visible(page.getByLabel('Kommentar', { exact: true }));
  const send = visible(page.getByRole('button', { name: 'Senden' }));
  const comments = /\/comments$/;
  await page.route(comments, (route) =>
    route.request().method() === 'POST'
      ? answer(route, 400, { error: FILTERED, fields: [{ field: 'body', message: FILTERED }] })
      : route.fallback(),
  );
  await field.fill('Mein Entwurf');
  await send.click();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(new RegExp(FILTERED));
  await expect(field).toHaveValue('Mein Entwurf');
  await expect(page.getByText(FILTERED)).toHaveCount(1);
  await page.unroute(comments);
  await field.fill('Mein Entwurf 2');
  await expect(page.getByText(FILTERED)).toHaveCount(0);
  await send.click();
  await expect(page.getByTestId('announcer')).toHaveText('Kommentar gesendet.');
  await expect(field).toBeFocused();

  // Vom Kommentar zum Profil, dort blockieren – nur mit der Tastatur erreichbar.
  const author = visible(page.getByRole('link', { name: 'Profil von Kim Kommentar' }));
  await tabTo(page, author);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/community/person/${other.userId}$`));
  await visible(page.getByRole('button', { name: 'Weitere Aktionen: Melden, Blockieren' })).click();
  await visible(page.getByRole('button', { name: 'Blockieren', exact: true })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Blockieren', exact: true })));
  await expect(page).toHaveURL(new RegExp(`/community/workout/${me.workoutId}$`));
  await expect(visible(page.getByRole('heading', { name: 'Zug von Lou Leser' }))).toBeFocused();
  await expect(page.getByTestId('announcer')).toHaveText('Kim Kommentar ist blockiert.');
  await expect(page.getByText('Na ja.')).toHaveCount(0);
});

test('Workout melden: Die Bestätigung steht im Bild und wird angesagt', async ({ browser }) => {
  test.setTimeout(120_000);
  const other = await member(browser, 'Mika Meldbar');
  const me = await member(browser, 'Noa Meldet');
  const { page } = me;
  await page.setViewportSize({ width: 320, height: 568 });
  // Ohne echte Meldung: Andere Tests erwarten eine leere Moderation in derselben Datenbank.
  await page.route(/\/reports$/, (route) =>
    route.request().method() === 'POST' ? answer(route, 201, {}) : route.fallback(),
  );
  await page.goto(`community/workout/${other.workoutId}`);
  // Ganz unten, wie nach dem Lesen der Kommentare.
  await visible(page.getByRole('button', { name: 'Senden' })).scrollIntoViewIfNeeded();
  await visible(page.getByRole('button', { name: 'Weitere Aktionen: Melden' })).click();
  await visible(page.getByRole('button', { name: 'Workout melden' })).click();
  await visible(page.getByRole('button', { name: 'Spam oder Werbung' })).click();
  const thanks = 'Danke. Ein Admin sieht sich die Meldung an.';
  const shown = page.locator('[role="status"]:not([data-testid="announcer"])');
  await expect(visible(shown.getByText(thanks))).toBeInViewport();
  await expect(page.getByTestId('announcer')).toHaveText(thanks);
});

test('Meldungen: kurze Namen, lange Texte aufklappbar', async ({ page }) => {
  const account = await confirmedAccount('Ada Kurz');
  grantRole(account.email, 'admin');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(page, account.password);
  await expect(page).toHaveURL(/\/admin\/uebungen$/);
  const person = (username: string) => ({
    userId: '00000000-0000-4000-8000-000000000001',
    username,
    displayName: username,
  });
  const report = (index: number, preview: string) => ({
    id: `00000000-0000-4000-8000-00000000001${String(index)}`,
    targetType: 'user',
    targetId: '00000000-0000-4000-8000-000000000001',
    reason: 'Beleidigung',
    status: 'open',
    createdAt: '2026-12-30T10:00:00.000Z',
    reporter: person('rita'),
    targetUser: person(`ziel${String(index)}`),
    preview,
    targetBanned: false,
  });
  const long = `@ziel1\nAnzeigename: Ziel Eins\nProfiltext: ${'Sehr langer Text. '.repeat(30)}${'x'.repeat(80)}`;
  await page.route(/\/admin\/reports\?/, (route) =>
    answer(route, 200, [report(1, long), report(2, '@ziel2')]),
  );
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('admin/meldungen');

  await expect(
    visible(
      page.getByRole('button', {
        name: /^Meldung zu Profil von @ziel1 \(Grund: Beleidigung, gemeldet .+ Uhr\) abweisen$/,
      }),
    ),
  ).toBeVisible();
  const more = page.getByRole('button', { name: /^Mehr anzeigen: Profil von/ });
  await expect(more).toHaveCount(1);
  const text = visible(page.getByText(/Sehr langer Text/));
  const height = async () => (await text.boundingBox())?.height ?? 0;
  const short = await height();
  await tabTo(page, visible(more));
  await page.keyboard.press('Enter');
  expect(await height()).toBeGreaterThan(short * 2);
  await expect(
    visible(page.getByRole('button', { name: /^Weniger anzeigen: Profil von/ })),
  ).toHaveAttribute('aria-expanded', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

test('Konto: Rechtliches als Zeilen, Exportfehler bei den Daten, Fokus beim Löschen', async ({
  page,
}) => {
  await signIn(page, await confirmedAccount('Kai Konto'));
  await expect(page).toHaveURL(/\/app\/$/);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('konto');

  await expect(visible(page.getByRole('link', { name: 'Kontakt' }))).toHaveAttribute(
    'href',
    'https://goldsteinpt.de/impressum/',
  );
  const row = await visible(page.getByRole('link', { name: 'Impressum' })).boundingBox();
  expect(row?.width).toBeGreaterThan(250);
  expect(row?.height).toBeGreaterThanOrEqual(56);

  await expect(
    visible(page.getByText(/sehen Trainer und Kunde gegenseitig Kontoname und E-Mail-Adresse\./)),
  ).toBeVisible();
  const save = await visible(page.getByRole('button', { name: 'Speichern' })).boundingBox();
  const profile = await visible(
    page.getByRole('link', { name: 'Zum Community-Profil' }),
  ).boundingBox();
  expect(profile?.y).toBeGreaterThan(save?.y ?? Infinity);

  await page.route(/\/account\/export$/, (route) => answer(route, 429, {}));
  await visible(page.getByRole('button', { name: 'Alle Daten (JSON)' })).click();
  const limit = visible(page.getByText(/^Zu viele Exporte/));
  await expect(limit).toBeVisible();
  const message = await limit.boundingBox();
  const signOut = await visible(page.getByRole('button', { name: 'Abmelden' })).boundingBox();
  expect(message?.y).toBeLessThan(signOut?.y ?? 0);

  const open = visible(page.getByRole('button', { name: 'Konto löschen …' }));
  await open.click();
  const question = visible(page.getByText(/^Das löscht dein Konto/));
  await expect(question).toBeFocused();
  // Lange Beschriftung: Der Button bleibt in der Karte.
  const confirm = await visible(
    page.getByRole('button', { name: 'Konto endgültig löschen' }),
  ).boundingBox();
  const text = await question.boundingBox();
  expect((confirm?.x ?? 0) + (confirm?.width ?? 999)).toBeLessThanOrEqual(
    (text?.x ?? 0) + (text?.width ?? 0) + 1,
  );
  await visible(page.getByRole('button', { name: 'Abbrechen' })).click();
  await expect(open).toBeFocused();

  // Falsches Passwort: die Meldung steht in der Rückfrage.
  await open.click();
  await visible(page.getByLabel('Passwort zur Bestätigung', { exact: true })).fill('falsch-falsch');
  await confirmClick(visible(page.getByRole('button', { name: 'Konto endgültig löschen' })));
  await expect(visible(page.getByRole('alert'))).toBeVisible();
  await expect(page).toHaveURL(/\/konto$/);

  await page.goto('community/suche');
  const hint = page.getByText('Gib mindestens zwei Zeichen ein.');
  await expect(visible(hint)).toBeVisible();
  await visible(page.getByLabel('Name oder Nutzername', { exact: true })).fill('ab');
  await expect(hint).toHaveCount(0);
});
