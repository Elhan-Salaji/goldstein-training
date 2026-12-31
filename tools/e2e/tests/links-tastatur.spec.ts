/** Jeder Link der App muss sich mit der Tastatur bedienen lassen (WCAG 2.1.1). */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { call, confirmedAccount, enableTwoFactor, grantRole, signIn, visible } from './helpers.ts';

const UUID = '[0-9a-f-]{36}';

/** Mit Tab bis zum Ziel, wie ohne Maus. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await target.waitFor();
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  throw new Error('Mit Tab nicht erreichbar');
}

/** Prüft das Ziel und löst den Link mit Enter aus. Weich, damit ein Lauf alle Stellen zeigt. */
async function enter(page: Page, link: Locator, path: string): Promise<void> {
  await link.waitFor();
  await expect.soft(link, path).toHaveAttribute('href', new RegExp(`^/app${path}$`), {
    timeout: 1000,
  });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await expect.soft(page, path).toHaveURL(new RegExp(`/app${path}$`), { timeout: 3000 });
}

const link = (page: Page, name: string | RegExp): Locator =>
  visible(page.getByRole('link', { name, exact: typeof name === 'string' }));

async function open(page: Page, start: string, name: string | RegExp, path: string) {
  await page.goto(start);
  await enter(page, link(page, name), path);
}

async function workout(page: Page, name: string, exerciseId: string): Promise<string> {
  const started = await call<{ id: string; startedAt: string }>(page, 'POST', '/workouts', {
    name,
  });
  await call(page, 'PUT', `/workouts/${started.id}`, {
    name,
    startedAt: started.startedAt,
    exercises: [{ exerciseId, sets: [{ metrics: { weight_kg: 40, reps: 10 }, completed: true }] }],
  });
  await call(page, 'POST', `/workouts/${started.id}/finish`, {});
  return started.id;
}

const profile = (page: Page, username: string, displayName: string, privacy: string) =>
  call<{ userId: string }>(page, 'PUT', '/profile', { username, displayName, privacy });

test('Links per Tastatur: Start, Profil, Verlauf, Community, Routinen', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  const other = await (await browser.newContext()).newPage();
  await signIn(page, await confirmedAccount('Lea Links'));
  await expect(page).toHaveURL(/\/app\/$/);
  await signIn(other, await confirmedAccount('Kai Klick'));
  await expect(other).toHaveURL(/\/app\/$/);

  // Ohne Routine bietet der Start an, eine anzulegen.
  await open(page, './', 'Oder eine Routine anlegen', '/routinen/neu');

  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Linkübung' } },
    exerciseType: 'weight_reps',
  });
  const theirExercise = await call<{ id: string }>(other, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Linkübung Kai' } },
    exerciseType: 'weight_reps',
  });
  const suffix = randomBytes(4).toString('hex');
  const me = await profile(page, `lea_${suffix}`, 'Lea Links', 'public');
  const them = await profile(other, `kai_${suffix}`, 'Kai Klick', 'public');
  const theirWorkout = await workout(other, 'Zug von Kai', theirExercise.id);
  await workout(page, 'Zug von Lea', exercise.id);
  await call(page, 'POST', `/profiles/${them.userId}/follow`, {});
  const routine = await call<{ id: string }>(page, 'POST', '/routines', {
    name: 'Ganzkörper',
    exercises: [],
  });

  await open(page, './', /^Ganzer Verlauf/, '/verlauf');
  await open(page, 'verlauf', /^Zur Statistik/, '/statistik');
  await open(page, 'profil', /^Routinen/, '/routinen');
  await open(page, 'profil', /^Community-Profil/, '/community/profil');
  for (const [name, path] of [
    [/^Statistiken/, '/statistik'],
    [/^Meilensteine/, '/meilensteine'],
    [/^Mein Trainer/, '/mein-trainer'],
    [/^Konto/, '/konto'],
  ] as const) {
    await page.goto('profil');
    await expect.soft(link(page, name)).toHaveAttribute('href', `/app${path}`, { timeout: 1000 });
  }
  await open(page, 'verlauf', /^Zug von Lea/, `/workout/${UUID}/zusammenfassung`);
  await open(page, 'routinen', 'Ganzkörper bearbeiten', `/routinen/${routine.id}`);
  await open(page, 'community/profil', 'Blockierte Personen', '/community/blockiert');
  await open(page, 'community/profil', 'Follower verwalten', '/community/follower');
  await open(page, 'community', /^Profil von Kai Klick,/, `/community/person/${them.userId}`);
  await open(
    page,
    'community',
    /^Workout Zug von Kai öffnen/,
    `/community/workout/${theirWorkout}`,
  );
  await open(
    page,
    `community/person/${them.userId}`,
    /^Zug von Kai/,
    `/community/workout/${theirWorkout}`,
  );
  await page.goto('community/suche');
  await visible(page.getByLabel('Name oder Nutzername', { exact: true })).fill(`kai_${suffix}`);
  await enter(page, link(page, 'Profil von Kai Klick'), `/community/person/${them.userId}`);

  // Die Anfrage-Zeile gibt es nur, wenn Folgen bestätigt werden muss.
  await profile(page, `lea_${suffix}`, 'Lea Links', 'followers');
  await call(other, 'POST', `/profiles/${me.userId}/follow`, {});
  await open(page, 'community', /^1 Folge-Anfrage/, '/community/anfragen');

  // Autor und Karte liegen nebeneinander, kein Bedienelement steckt im anderen.
  await page.goto('community');
  await expect(link(page, /^Workout Zug von Kai öffnen/)).toBeVisible();
  await expect(page.locator('a a, a button, a [role="button"], [role="button"] a')).toHaveCount(0);

  // Lizenz-Link: führt nach außen, in einen eigenen Tab. Eigene Übungen haben keine Lizenz.
  const license = 'https://creativecommons.org/licenses/by-sa/4.0/';
  await page
    .context()
    .route('https://creativecommons.org/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Lizenz' }),
    );
  await page.route(new RegExp(`/exercises/${exercise.id}$`), async (route) => {
    if (route.request().resourceType() === 'document') return route.fallback();
    const response = await route.fetch();
    const json = (await response.json()) as object;
    return route.fulfill({
      response,
      json: { ...json, license: { name: 'CC-BY-SA 4.0', author: 'wger', url: license } },
    });
  });
  await page.goto(`uebung/${exercise.id}`);
  await visible(page.getByRole('tab', { name: /Anleitung/ })).click();
  const external = link(page, 'Lizenz ansehen');
  await external.waitFor();
  await expect.soft(external).toHaveAttribute('href', license, { timeout: 1000 });
  await expect.soft(external).toHaveAttribute('target', '_blank', { timeout: 1000 });
  await tabTo(page, external);
  const popup = page.waitForEvent('popup', { timeout: 3000 }).catch(() => null);
  await page.keyboard.press('Enter');
  const opened = await popup;
  expect.soft(opened, 'Lizenz öffnet in neuem Tab').not.toBeNull();
  if (opened !== null) await expect.soft(opened).toHaveURL(license);

  // Strg bzw. Cmd öffnet einen neuen Tab und lässt die Seite stehen.
  for (const [start, name, path] of [
    ['profil', /^Routinen/, '/routinen'],
    ['community', /^Workout Zug von Kai öffnen/, `/community/workout/${theirWorkout}`],
  ] as const) {
    await page.goto(start);
    const before = page.url();
    const [tab] = await Promise.all([
      page
        .context()
        .waitForEvent('page', { timeout: 5000 })
        .catch(() => null),
      link(page, name).click({ modifiers: ['ControlOrMeta'] }),
    ]);
    expect.soft(tab, `${path} in neuem Tab`).not.toBeNull();
    if (tab !== null) {
      await expect.soft(tab).toHaveURL(new RegExp(`/app${path}$`));
      await tab.close();
    }
    expect.soft(page.url()).toBe(before);
  }
});

test('Links per Tastatur: Bestätigungsseite', async ({ page }) => {
  await open(page, 'e-mail-bestaetigt', 'Zur Anmeldung', '/anmelden');
});

/** Alle Specs teilen sich die Datenbank; die Moderationstests erwarten keine übrige Trainerrolle. */
let trainerEmail: string | undefined;
test.afterEach(() => {
  if (trainerEmail === undefined) return;
  execFileSync(
    'pnpm',
    ['--silent', '--filter', '@gt/api', 'role', 'revoke', trainerEmail, 'trainer'],
    {
      stdio: 'pipe',
    },
  );
  trainerEmail = undefined;
});

test('Links per Tastatur: Routine eines Kunden', async ({ browser }) => {
  test.setTimeout(150_000);
  const client = await confirmedAccount('Kim Kunde');
  const trainer = await confirmedAccount('Tara Trainerin');
  grantRole(trainer.email, 'trainer');
  trainerEmail = trainer.email;
  const trainerPage = await (await browser.newContext()).newPage();
  await signIn(trainerPage, trainer);
  await expect(trainerPage).toHaveURL(/\/trainer\/zwei-faktor$/);
  await enableTwoFactor(trainerPage, trainer.password);
  await expect(trainerPage).toHaveURL(/\/trainer$/);

  const clientPage = await (await browser.newContext()).newPage();
  await signIn(clientPage, client);
  await expect(clientPage).toHaveURL(/\/app\/$/);
  await clientPage.goto('mein-trainer');
  await visible(clientPage.getByLabel('E-Mail des Trainers', { exact: true })).fill(trainer.email);
  await visible(clientPage.getByRole('button', { name: 'Anfragen und Daten freigeben' })).click();
  await expect(visible(clientPage.getByText('Angefragt', { exact: true }))).toBeVisible();

  await trainerPage.reload();
  await visible(
    trainerPage.getByRole('button', { name: 'Anfrage von Kim Kunde annehmen' }),
  ).click();
  await visible(trainerPage.getByRole('link', { name: /Kim Kunde/ })).click();
  await expect(trainerPage).toHaveURL(new RegExp(`/trainer/kunde/${UUID}$`));
  const clientId = trainerPage.url().split('/').at(-1) ?? '';
  const routine = await call<{ id: string }>(
    trainerPage,
    'POST',
    `/trainer/clients/${clientId}/routines`,
    { name: 'Plan Woche 1', exercises: [] },
  );
  await open(clientPage, './', /Dein Trainer/, '/mein-trainer');
  await open(
    trainerPage,
    `trainer/kunde/${clientId}`,
    /^Plan Woche 1/,
    `/trainer/kunde/${clientId}/routine/${routine.id}`,
  );
});
