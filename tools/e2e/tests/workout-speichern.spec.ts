/**
 * Ein Workout geht beim Speichern weder verloren noch wieder auf: langsames Netz,
 * Serverfehler, offline, Neuladen, eine verlorene Antwort aufs Beenden, ein
 * zweites Gerät und das Abmelden mit Ungespeichertem.
 */
import { expect, type Page, type Route, test } from '@playwright/test';
import { API, call, confirmClick, confirmedAccount, signIn, visible } from './helpers.ts';

interface Workout {
  name: string;
  notes: string;
  startedAt: string;
  endedAt: string | null;
  exercises: {
    exerciseId: string;
    sets: { setType: string; completed: boolean; metrics: Record<string, number> }[];
  }[];
}

const PREFIX = 'gt.workout-entwurf.';
const FINISHED =
  'Dieses Workout wurde schon beendet. Deine letzten Änderungen wurden nicht übernommen.';
const CHANGED = /^Dieses Workout wurde inzwischen anderswo geändert\./;
const UNSAVED = 'Dein laufendes Workout ist noch nicht gespeichert. Trotzdem abmelden?';

const draftKeys = (page: Page) =>
  page.evaluate(
    (prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
    PREFIX,
  );

const storedDraft = (page: Page) =>
  page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((entry) => entry.startsWith(prefix));
    return key === undefined ? null : (localStorage.getItem(key) ?? null);
  }, PREFIX);

/** Zweites Gerät: denselben Stand mit anderem Gewicht speichern. */
async function saveElsewhere(first: Page, id: string, weight: number) {
  // Eigener Tab: Die Störungen des ersten gelten hier nicht.
  const page = await first.context().newPage();
  await page.goto('');
  const workout = await call<Workout>(page, 'GET', `/workouts/${id}`);
  await call(page, 'PUT', `/workouts/${id}`, {
    name: workout.name,
    notes: workout.notes,
    startedAt: workout.startedAt,
    endedAt: null,
    exercises: workout.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets.map((set) => ({
        setType: set.setType,
        completed: set.completed,
        metrics: { ...set.metrics, weight_kg: weight },
      })),
    })),
  });
  await page.close();
}

/** Die App kommt aus dem Hintergrund zurück. */
const switchTab = (page: Page) =>
  page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

/** Anzahl der PUT-Anfragen ab jetzt. */
function countPuts(page: Page) {
  const puts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT') puts.push(request.url());
  });
  return () => puts.length;
}

/** Angemeldet, mit laufendem Workout und einer Übung. */
async function startWorkout(page: Page) {
  const account = await confirmedAccount('Sina Speichert');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);
  const exercise = await call<{ name: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });
  await visible(page.getByRole('button', { name: 'Leeres Workout starten' })).click();
  await expect(page).toHaveURL(/\/app\/workout\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').at(-1) ?? '';
  await visible(page.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(page.getByLabel('Übung suchen', { exact: true })).fill('E2E Rudern');
  await visible(page.getByRole('button', { name: /^E2E Rudern/ })).click();

  const field = (label: string, set: number) =>
    visible(page.getByLabel(`${label} Satz ${String(set)} ${exercise.name}`, { exact: true }));
  const done = (set: number) =>
    visible(page.getByRole('checkbox', { name: `Satz ${String(set)} ${exercise.name} erledigt` }));
  await field('kg', 1).fill('60');
  await field('Wdh', 1).fill('8');
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  const server = () => call<Workout>(page, 'GET', `/workouts/${id}`);
  return { account, id, field, done, server };
}

/** Nur das Speichern stören, Lesen und Beenden bleiben. */
async function onSave(page: Page, id: string, handle: (route: Route) => Promise<void>) {
  await page.route(`**/workouts/${id}`, (route) =>
    route.request().method() === 'PUT' ? handle(route) : route.continue(),
  );
}

const answer = (status: number, error: string) => (route: Route) =>
  route.fulfill({
    status,
    headers: {
      'access-control-allow-origin': new URL(route.request().headers()['origin'] ?? '').origin,
      'access-control-allow-credentials': 'true',
    },
    json: { error },
  });

const broken = answer(500, 'Testfehler.');
const offline = (route: Route) => route.abort('internetdisconnected');

test('Eingaben während eines langsamen Beendens öffnen das Workout nicht wieder', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await done(1).click();
  await visible(page.getByRole('button', { name: '+ Satz hinzufügen' })).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  const second = await done(2).boundingBox();
  if (second === null) throw new Error('Satz 2 nicht sichtbar');

  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes(`/workouts/${id}`)) {
      writes.push(request.method());
    }
  });
  await onSave(page, id, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  // Ein Stand, der noch gespeichert werden muss, dann sofort beenden.
  await field('kg', 2).fill('70');
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Trotzdem beenden' })));
  await page.waitForTimeout(300);
  // Gesperrt: Der Tipp auf den Haken von Satz 2 bewirkt nichts.
  await page.touchscreen.tap(second.x + second.width / 2, second.y + second.height / 2);
  await expect(done(2)).toHaveAttribute('aria-checked', 'false');

  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/, { timeout: 15_000 });
  await page.waitForTimeout(4000);
  expect(writes.at(-1)).toBe('POST');
  const workout = await server();
  expect(workout.endedAt).not.toBeNull();
  expect(workout.exercises[0]?.sets.map((set) => set.completed)).toEqual([true, false]);
  expect(workout.exercises[0]?.sets[1]?.metrics['weight_kg']).toBe(70);
});

test('Während des Beendens zurück und wieder hinein: Es bleibt beendet', async ({ page }) => {
  const { id, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/workouts/${id}/finish`, async (route) => {
    await held;
    await route.continue();
  });
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await page.waitForTimeout(300);
  await page.goBack();
  await visible(page.getByRole('button', { name: 'Fortsetzen' })).click();
  // Solange das Beenden läuft, lädt der neue Bildschirm nicht: nichts zu bearbeiten.
  await page.waitForTimeout(1500);
  await expect(
    page.getByRole('button', { name: '+ Übung hinzufügen' }).locator('visible=true'),
  ).toHaveCount(0);
  release();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/, { timeout: 15_000 });
  expect((await server()).endedAt).not.toBeNull();
});

test('Minimieren bei Serverfehler bleibt auf der Seite; der Entwurf übersteht ein Neuladen', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await onSave(page, id, broken);
  await field('kg', 1).fill('99');
  await done(1).click();
  await visible(page.getByRole('button', { name: 'Workout minimieren' })).click();
  await expect(visible(page.getByText(/^Nicht minimiert:/))).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/workout/${id}$`));
  await expect(field('kg', 1)).toHaveValue('99');

  await page.reload();
  await expect(field('kg', 1)).toHaveValue('99');
  await expect(done(1)).toHaveAttribute('aria-checked', 'true');

  await page.unroute(`**/workouts/${id}`);
  await page.reload();
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'])
    .toBe(99);
  await visible(page.getByRole('button', { name: 'Workout minimieren' })).click();
  await expect(page).toHaveURL(/\/app\/$/);
});

test('Offline zurück und neu geladen: Die Eingaben werden nachgesendet', async ({ page }) => {
  const { id, field, done, server } = await startWorkout(page);
  await onSave(page, id, (route) => route.abort('internetdisconnected'));
  await field('kg', 1).fill('82,5');
  await done(1).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/$/);
  await page.reload();
  await page.unroute(`**/workouts/${id}`);
  await visible(page.getByRole('button', { name: 'Fortsetzen' })).click();
  await expect(field('kg', 1)).toHaveValue('82,5');
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0])
    .toMatchObject({ completed: true, metrics: { weight_kg: 82.5 } });
  await expect.poll(() => draftKeys(page)).toEqual([]);
});

test('Geht die Antwort aufs Beenden verloren, öffnet keine Eingabe das Workout wieder', async ({
  page,
}) => {
  const { id, field, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  // Die API beendet, die App erfährt es nicht.
  await page.route(`**/workouts/${id}/finish`, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await expect(
    visible(page.getByText(/^(Keine Verbindung|Die API ist nicht erreichbar)/)),
  ).toBeVisible();
  await field('kg', 1).fill('61');
  await expect(visible(page.getByText(FINISHED))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Zur Zusammenfassung' })).click();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
  expect((await server()).endedAt).not.toBeNull();
});

test('Ging nichts verloren, führt das zweite „Fertig“ still zur Zusammenfassung', async ({
  page,
}) => {
  const { id, done } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  await page.route(`**/workouts/${id}/finish`, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  const fertig = visible(page.getByRole('button', { name: 'Fertig', exact: true }));
  await fertig.click();
  await expect(
    visible(page.getByText(/^(Keine Verbindung|Die API ist nicht erreichbar)/)),
  ).toBeVisible();
  await fertig.click();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
});

// Die Störung endet, bevor die App es erneut versucht: Erst dann ginge ein PUT durch.
const recoveries: { way: string; recover: (page: Page, id: string) => Promise<unknown> }[] = [
  {
    way: 'Neuladen',
    recover: async (page, id) => {
      await page.unroute(`**/workouts/${id}`);
      await page.reload();
    },
  },
  {
    way: 'Tab-Wechsel',
    recover: async (page, id) => {
      await page.unroute(`**/workouts/${id}`);
      await switchTab(page);
    },
  },
  {
    way: 'Netz wieder da',
    recover: async (page, id) => {
      await page.unroute(`**/workouts/${id}`);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    },
  },
];

for (const { way, recover } of recoveries) {
  test(`Anderswo beendet, hier noch Ungespeichertes (${way}): Es bleibt beendet`, async ({
    page,
  }) => {
    const { id, field, done, server } = await startWorkout(page);
    await done(1).click();
    await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
    await onSave(page, id, broken);
    await field('kg', 1).fill('99');
    await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
    await call(page, 'POST', `/workouts/${id}/finish`, {});
    const puts = countPuts(page);
    await recover(page, id);
    await expect(visible(page.getByText(FINISHED))).toBeVisible();
    expect(puts()).toBe(0);
    await visible(page.getByRole('button', { name: 'Zur Zusammenfassung' })).click();
    await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
    expect((await server()).endedAt).not.toBeNull();
    await expect.poll(() => draftKeys(page)).toEqual([]);
  });
}

test('Antwortet die API mit 409, wird nicht erneut gesendet', async ({ page }) => {
  const { id, field, done } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  await call(page, 'POST', `/workouts/${id}/finish`, {});
  await onSave(page, id, answer(409, 'Dieses Workout ist schon beendet.'));
  const puts = countPuts(page);
  await field('kg', 1).fill('99');
  await expect(visible(page.getByText(FINISHED))).toBeVisible();
  await switchTab(page);
  await page.waitForTimeout(1500);
  expect(puts()).toBe(1);
  await visible(page.getByRole('button', { name: 'Zur Zusammenfassung' })).click();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
});

for (const way of ['Neuladen', 'Netz wieder da'] as const) {
  test(`Ein alter Entwurf überschreibt keinen neueren Stand (${way})`, async ({ page }) => {
    const { id, field, server } = await startWorkout(page);
    await onSave(page, id, offline);
    await field('kg', 1).fill('61');
    await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
    await saveElsewhere(page, id, 150);
    const puts = countPuts(page);
    await page.unroute(`**/workouts/${id}`);
    if (way === 'Neuladen') await page.reload();
    else await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(visible(page.getByText(CHANGED))).toBeVisible();
    await expect(field('kg', 1)).toHaveValue('150');
    await page.waitForTimeout(1500);
    expect(puts()).toBe(0);
    expect((await server()).exercises[0]?.sets[0]?.metrics['weight_kg']).toBe(150);
    await expect.poll(() => draftKeys(page)).toEqual([]);
  });
}

test('Kam das Speichern ohne Antwort an, gilt der Entwurf nicht als überholt', async ({ page }) => {
  const { id, field, server } = await startWorkout(page);
  await onSave(page, id, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await field('kg', 1).fill('61');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  await page.unroute(`**/workouts/${id}`);
  await onSave(page, id, offline);
  await field('kg', 1).fill('62');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  await page.unroute(`**/workouts/${id}`);
  await page.reload();
  await expect(field('kg', 1)).toHaveValue('62');
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'])
    .toBe(62);
});

test('Es ist nie mehr als ein Speichern unterwegs', async ({ page }) => {
  const { id, field, server } = await startWorkout(page);
  let running = 0;
  let most = 0;
  await onSave(page, id, async (route) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    running -= 1;
    await route.continue();
  });
  for (const weight of ['61', '62', '63']) {
    await field('kg', 1).fill(weight);
    await page.waitForTimeout(900);
  }
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'], {
      timeout: 15_000,
    })
    .toBe(63);
  expect(most).toBe(1);
});

test('Abmelden sendet erst, was noch wartet', async ({ page }) => {
  const { account, id, field } = await startWorkout(page);
  await onSave(page, id, offline);
  await field('kg', 1).fill('77');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  // Die Störung endet erst auf der Konto-Seite: Sonst sendet schon das Verlassen.
  await page.goto('konto');
  await expect(visible(page.getByRole('button', { name: 'Abmelden', exact: true }))).toBeVisible();
  await page.unroute(`**/workouts/${id}`);
  await visible(page.getByRole('button', { name: 'Abmelden', exact: true })).click();
  await expect(page).toHaveURL(/anmelden$/);
  await expect(page.getByText(UNSAVED)).toHaveCount(0);
  expect(await draftKeys(page)).toEqual([]);
  await signIn(page, account);
  const workout = await call<Workout>(page, 'GET', `/workouts/${id}`);
  expect(workout.exercises[0]?.sets[0]?.metrics['weight_kg']).toBe(77);
});

test('Abmelden mit Ungespeichertem fragt nach', async ({ page }) => {
  const { id, field } = await startWorkout(page);
  await onSave(page, id, offline);
  await field('kg', 1).fill('77');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  await page.goto('konto');
  const signOut = visible(page.getByRole('button', { name: 'Abmelden', exact: true }));
  await signOut.click();
  await expect(visible(page.getByText(UNSAVED))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Angemeldet bleiben' })).click();
  await expect(page).toHaveURL(/konto$/);
  await expect(page.getByText(UNSAVED)).toHaveCount(0);
  expect(await draftKeys(page)).toHaveLength(1);

  await signOut.click();
  await confirmClick(visible(page.getByRole('button', { name: 'Trotzdem abmelden' })));
  await expect(page).toHaveURL(/anmelden$/);
  expect(await draftKeys(page)).toEqual([]);
});

test('Sitzung abgelaufen: Der Entwurf wartet auf dasselbe Konto', async ({ page }) => {
  const { account, id, field, server } = await startWorkout(page);
  await onSave(page, id, offline);
  await field('kg', 1).fill('88');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  await page.context().clearCookies();
  await page.unroute(`**/workouts/${id}`);
  await page.reload();
  await expect(visible(page.getByText('Nicht angemeldet'))).toBeVisible();
  expect(await draftKeys(page)).toHaveLength(1);
  await signIn(page, account);
  await page.goto(`workout/${id}`);
  await expect(field('kg', 1)).toHaveValue('88');
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'])
    .toBe(88);
});

test('Ein anderes Konto sieht den Entwurf nicht, er wird gelöscht', async ({ page }) => {
  const { id, field } = await startWorkout(page);
  await onSave(page, id, offline);
  await field('kg', 1).fill('88');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  const me = await call<{ id: string }>(page, 'GET', '/me');
  expect(await draftKeys(page)).toEqual([`${PREFIX}${me.id}.${id}`]);
  // Nur was zum Wiederherstellen nötig ist.
  expect(await storedDraft(page)).not.toContain('previousSets');
  await page.context().clearCookies();
  await page.unroute(`**/workouts/${id}`);

  await signIn(page, await confirmedAccount('Bea Andere'));
  await expect(page).toHaveURL(/\/app\/$/);
  expect(await draftKeys(page)).toEqual([]);
  const puts = countPuts(page);
  await page.goto(`workout/${id}`);
  await expect(visible(page.getByText('Workout nicht gefunden'))).toBeVisible();
  expect(puts()).toBe(0);
});

test('Ein kaputter oder abgelaufener Entwurf wird verworfen', async ({ page }) => {
  const { id, field } = await startWorkout(page);
  await onSave(page, id, offline);
  await field('kg', 1).fill('88');
  await expect(visible(page.getByText(/^Nicht gespeichert:/))).toBeVisible();
  const [key = ''] = await draftKeys(page);
  const entry = await storedDraft(page);
  await page.unroute(`**/workouts/${id}`);
  const eightDays = 8 * 24 * 60 * 60 * 1000;
  for (const broken of [
    '{}',
    'kein JSON',
    JSON.stringify({ ...JSON.parse(entry ?? '{}'), savedAt: Date.now() - eightDays }),
  ]) {
    // Erst weg vom Bildschirm, sonst schreibt er den Eintrag beim Verlassen neu.
    await page.goto('konto');
    await page.evaluate(([name, value]) => localStorage.setItem(name, value), [
      key,
      broken,
    ] as const);
    await page.goto(`workout/${id}`);
    await expect(visible(page.getByRole('button', { name: '+ Übung hinzufügen' }))).toBeVisible();
    await expect.poll(() => draftKeys(page)).toEqual([]);
  }
});

test('Verwerfen in einem veralteten Tab löscht kein beendetes Workout', async ({ page }) => {
  const { id, done, server } = await startWorkout(page);
  await done(1).click();
  await expect(visible(page.getByText('Gespeichert'))).toBeVisible();
  await call(page, 'POST', `/workouts/${id}/finish`, {});
  await visible(page.getByRole('button', { name: 'Workout verwerfen' })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Verwerfen', exact: true })));
  await expect(
    visible(page.getByText('Dieses Workout wurde schon beendet. Es wurde nicht verworfen.')),
  ).toBeVisible();
  await visible(page.getByRole('button', { name: 'Zur Zusammenfassung' })).click();
  await expect(page).toHaveURL(/zusammenfassung\?neu=1$/);
  expect((await server()).endedAt).not.toBeNull();
});

test('Die Meldung zum gescheiterten Verwerfen bleibt stehen', async ({ page }) => {
  const { id, field, server } = await startWorkout(page);
  await page.route(`${API}/workouts/${id}`, (route) =>
    route.request().method() === 'DELETE' ? broken(route) : route.fallback(),
  );
  // Noch nicht gespeichert, wenn verworfen wird: Danach speichert die App nach.
  await field('kg', 1).fill('64');
  await visible(page.getByRole('button', { name: 'Workout verwerfen' })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Verwerfen', exact: true })));
  await expect(visible(page.getByText('Nicht verworfen: Testfehler.'))).toBeVisible();
  await expect
    .poll(async () => (await server()).exercises[0]?.sets[0]?.metrics['weight_kg'])
    .toBe(64);
  await page.waitForTimeout(1000);
  await expect(visible(page.getByText('Nicht verworfen: Testfehler.'))).toBeVisible();
});

test('Ein abgelehnter Wert wird nicht als Verbindungsproblem gemeldet', async ({ page }) => {
  const { id, field } = await startWorkout(page);
  await field('kg', 1).fill('100000');
  await visible(page.getByRole('button', { name: 'Workout minimieren' })).click();
  const message = visible(page.getByText(/^Nicht minimiert:/));
  await expect(message).toContainText('Korrigiere den Wert');
  await expect(message).not.toContainText('Verbindung');
  await expect(page).toHaveURL(new RegExp(`/workout/${id}$`));
});
