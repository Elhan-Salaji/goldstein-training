/** Rückfragen im laufenden Workout (#220): Abbruch per Knopf und Escape, Bestätigung. */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible, confirmClick } from './helpers.ts';

async function startedWorkout(page: Page, name: string) {
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name } },
    exerciseType: 'weight_reps',
  });
  const startedAt = new Date().toISOString();
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  return { exercise, workout, startedAt };
}

const set = (completed: boolean, setType = 'normal') => ({
  setType,
  metrics: completed ? { weight_kg: 60, reps: 8 } : {},
  completed,
});

const block = (exerciseId: string, sets: unknown[]) => ({
  exerciseId,
  supersetGroup: null,
  restSeconds: 90,
  notes: '',
  sets,
});

test('„Fertig“ mit offenen Sätzen fragt nach', async ({ page }) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Frieda Fertig');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Drücken');
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Offen',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [
      block(exercise.id, [
        { setType: 'normal', metrics: { weight_kg: 222.25, reps: 100 }, completed: true },
        set(false),
        set(false, 'warmup'),
      ]),
    ],
  });
  await page.goto(`workout/${workout.id}`);

  const finish = visible(page.getByRole('button', { name: 'Fertig', exact: true }));
  const question = visible(page.getByText('Noch 2 Sätze offen.', { exact: false }));
  await finish.click();
  await expect(question).toBeFocused();
  await visible(page.getByRole('button', { name: 'Weiter trainieren' })).click();
  await expect(question).toHaveCount(0);
  await expect(finish).toBeFocused();

  await finish.click();
  await expect(question).toBeFocused();
  // Noch einmal „Fertig“ bei offener Rückfrage: Der Fokus kommt zurück zur Frage.
  await finish.click();
  await expect(question).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(finish).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/workout/${workout.id}$`));

  // Die Satzart steht im Namen des Hakens, nicht nur als Kürzel davor.
  await expect(
    visible(page.getByRole('checkbox', { name: 'Satz 3 E2E Drücken erledigt, Aufwärmsatz' })),
  ).toBeVisible();

  // Leertaste hakt ab, ohne zusätzlich die Liste zu rollen.
  await page.setViewportSize({ width: 412, height: 500 });
  const box = visible(page.getByRole('checkbox', { name: 'Satz 1 E2E Drücken erledigt' }));
  await box.focus();
  const scrolled = () =>
    box.evaluate((node) => {
      let parent = node.parentElement;
      while (parent !== null && parent.scrollHeight <= parent.clientHeight) {
        parent = parent.parentElement;
      }
      return parent?.scrollTop ?? -1;
    });
  const before = await scrolled();
  expect(before).toBeGreaterThanOrEqual(0);
  for (const checked of ['false', 'true']) {
    await page.keyboard.press('Space');
    await expect(box).toHaveAttribute('aria-checked', checked);
    await page.waitForTimeout(300);
    expect(await scrolled()).toBe(before);
  }

  await finish.click();
  await confirmClick(visible(page.getByRole('button', { name: 'Trotzdem beenden' })));
  await expect(page).toHaveURL(/zusammenfassung$/);

  // Bei 320 px bleiben Zahl und Einheit in einer Zeile.
  await page.setViewportSize({ width: 320, height: 740 });
  const volume = visible(page.getByText('22.225 kg', { exact: true }));
  expect(
    await volume.evaluate(
      (node) => node.clientHeight / parseFloat(getComputedStyle(node).lineHeight),
    ),
  ).toBeLessThan(1.5);
  expect(errors).toEqual([]);
});

test('„Übung entfernen“ fragt nur bei eingetragenen Sätzen nach', async ({ page }) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Emil Entfernt');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Ziehen');
  const empty = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Leer' } },
    exerciseType: 'weight_reps',
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Entfernen',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [block(exercise.id, [set(true)]), block(empty.id, [set(false)])],
  });
  await page.goto(`workout/${workout.id}`);

  const menu = (name: string) =>
    visible(page.getByRole('button', { name: `Optionen für ${name}` }));
  const remove = async (name: string) => {
    await menu(name).press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await visible(page.getByRole('button', { name: 'Übung entfernen' })).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  const question = page.getByText('„E2E Ziehen“ entfernen?', { exact: false });

  await remove('E2E Leer');
  await expect(menu('E2E Leer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Behalten' })).toHaveCount(0);

  await remove('E2E Ziehen');
  await expect(visible(question)).toBeFocused();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(menu('E2E Ziehen')).toBeFocused();

  await remove('E2E Ziehen');
  await expect(visible(question)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(menu('E2E Ziehen')).toBeFocused();

  await remove('E2E Ziehen');
  await confirmClick(visible(page.getByRole('button', { name: 'Entfernen', exact: true })));
  await expect(menu('E2E Ziehen')).toHaveCount(0);
  await expect(visible(page.getByText('Füge die erste Übung hinzu, um loszulegen.'))).toBeVisible();
  expect(errors).toEqual([]);
});

test('Zwei Übungen nacheinander entfernen: Fokus, Fußbutton, Nachbar', async ({ page }) => {
  const account = await confirmedAccount('Zoe Zwei');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Eins');
  const second = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Zwei' } },
    exerciseType: 'weight_reps',
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Zwei',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [block(exercise.id, [set(false), set(true)]), block(second.id, [set(true)])],
  });
  await page.goto(`workout/${workout.id}`);

  const menu = (name: string) =>
    visible(page.getByRole('button', { name: `Optionen für ${name}` }));
  const remove = async (name: string) => {
    await menu(name).press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await visible(page.getByRole('button', { name: 'Übung entfernen' })).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  const question = (name: string) => visible(page.getByText(`„${name}“ entfernen?`));
  const footer = visible(page.getByRole('button', { name: /abhaken · Pause/ }));

  await remove('E2E Eins');
  await expect(question('E2E Eins')).toBeFocused();
  await expect(footer).toBeDisabled();
  await remove('E2E Zwei');
  await expect(question('E2E Zwei')).toBeFocused();

  // Die untere Übung zuerst: Die obere wird noch abgefragt, also „Übung hinzufügen“.
  const confirm = visible(page.getByRole('button', { name: 'Entfernen', exact: true }));
  const add = visible(page.getByRole('button', { name: '+ Übung hinzufügen' }));
  await confirmClick(confirm);
  await expect(question('E2E Zwei')).toHaveCount(0);
  await expect(question('E2E Eins')).toBeVisible();
  await expect(add).toBeFocused();
  await confirmClick(confirm);
  await expect(question('E2E Eins')).toHaveCount(0);
  await expect(add).toBeFocused();
});

test('Nach dem Entfernen bekommt die Nachbarübung den Fokus', async ({ page }) => {
  const account = await confirmedAccount('Nils Nachbar');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Vorne');
  const second = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Hinten' } },
    exerciseType: 'weight_reps',
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Nachbar',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [block(exercise.id, [set(true)]), block(second.id, [set(false)])],
  });
  await page.goto(`workout/${workout.id}`);
  await visible(page.getByRole('button', { name: 'Optionen für E2E Vorne' })).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await visible(page.getByRole('button', { name: 'Übung entfernen' })).press('Enter');
  await confirmClick(visible(page.getByRole('button', { name: 'Entfernen', exact: true })));
  await expect(
    visible(page.getByRole('button', { name: 'Optionen für E2E Hinten' })),
  ).toBeFocused();
});

test('Ein alter Satzfehler verdeckt die Meldung zu „Fertig“ nicht', async ({ page }) => {
  const account = await confirmedAccount('Fred Fehler');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Fehler');
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Fehler',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [block(exercise.id, [set(false)])],
  });
  await page.goto(`workout/${workout.id}`);
  await visible(page.getByRole('button', { name: /abhaken · Pause/ })).click();
  const setError = visible(page.getByText('E2E Fehler: Bitte kg eintragen.'));
  await expect(setError).toBeVisible();
  await visible(page.getByRole('button', { name: 'Fertig', exact: true })).click();
  await expect(visible(page.getByText(/^Hake mindestens einen Satz ab/))).toBeVisible();
});

/** Zwei oder drei Klicks an derselben Stelle, wie bei einem schnellen Doppelklick. */
async function multiClick(
  page: Page,
  target: Locator,
  count: number,
  gap: number,
  pause: (ms: number) => Promise<void> = (ms) => page.waitForTimeout(ms),
) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box === null) throw new Error('Ziel nicht sichtbar');
  for (let index = 1; index <= count; index += 1) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: index });
    if (index < count) await pause(gap);
  }
}

function deletions(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') seen.push(request.url());
  });
  return seen;
}

const GAPS = [50, 80, 150];
const WIDTHS = [320, 390, 440];
const NAMES = ['E2E Klick A', 'E2E Klick B', 'E2E Klick C'];

/** Workout mit drei Übungen, je ein abgehakter Satz. */
async function threeExercises(page: Page, account: string) {
  await signIn(page, await confirmedAccount(account));
  const { exercise, workout, startedAt } = await startedWorkout(page, NAMES[0] ?? '');
  const ids = [exercise.id];
  for (const name of NAMES.slice(1)) {
    const created = await call<{ id: string }>(page, 'POST', '/exercises', {
      translations: { de: { name } },
      exerciseType: 'weight_reps',
    });
    ids.push(created.id);
  }
  const content = {
    name: 'Klick',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: ids.map((id) => block(id, [set(true)])),
  };
  await call(page, 'PUT', `/workouts/${workout.id}`, content);
  return { workout, content };
}

const discardButton = (page: Page) =>
  visible(page.getByRole('button', { name: 'Workout verwerfen' }));
const discardQuestion = (page: Page) =>
  visible(page.getByText('Das Workout und alle Sätze', { exact: false }));

test('Mehrfachklick und gehaltene Taste verwerfen das Workout nicht', async ({ page }) => {
  const { workout } = await threeExercises(page, 'Klara Klick');
  const deleted = deletions(page);
  const discard = discardButton(page);
  const question = discardQuestion(page);
  const confirm = visible(page.getByRole('button', { name: 'Verwerfen', exact: true }));

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`workout/${workout.id}`);
    for (const gap of GAPS) {
      for (const count of [2, 3]) {
        // Ganz nach unten gescrollt: So rückt „Verwerfen“ unter den Zeiger.
        await discard.evaluate((node) => {
          node.scrollIntoView({ block: 'end' });
        });
        await multiClick(page, discard, count, gap);
        await expect(question).toBeVisible();
        await visible(page.getByRole('button', { name: 'Behalten' })).click();
        // Ruhe: Abgewiesene Klicks halten auch den Auslöser noch kurz gesperrt.
        await page.waitForTimeout(600);
      }
    }
    for (const name of NAMES) {
      await expect(
        visible(page.getByRole('button', { name: `Optionen für ${name}` })),
      ).toBeVisible();
    }
  }
  expect(deleted).toEqual([]);

  // Enter doppelt und gehalten auf dem fokussierten Bestätigen-Knopf.
  await discard.press('Enter');
  await expect(question).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirm).toBeFocused();
  await expect(confirm).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  for (let repeat = 0; repeat < 20; repeat += 1) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(50);
  }
  await page.keyboard.up('Enter');
  await expect(question).toBeVisible();
  expect(deleted).toEqual([]);

  // Nach der Wartezeit löscht ein Doppelklick genau einmal.
  await multiClick(page, confirm, 2, 80);
  await expect.poll(() => deleted.length).toBe(1);
  await page.waitForTimeout(600);
  expect(deleted).toHaveLength(1);
});

test('Mehrfachklick auf „Entfernen“ trifft nichts Nachgerücktes', async ({ page }) => {
  const { workout, content } = await threeExercises(page, 'Rudi Rutsch');
  const deleted = deletions(page);
  // Der Schutz misst an der Uhr, wann ein Klick verarbeitet wird. Unter Last liegen zwischen zwei
  // Klicks hier mehr als 500 ms, gewollt sind 50 bis 150. Deshalb stellt der Test die Uhr der App.
  let now = Date.now();
  const advance = async (ms: number) => {
    now += ms;
    await page.clock.setFixedTime(now);
  };
  const menu = (name: string) =>
    visible(page.getByRole('button', { name: `Optionen für ${name}` }));
  const askRemove = async (name: string) => {
    // Ruhe seit dem letzten Klick, dann steht die Uhr, bis der Test sie weiterstellt.
    await advance(600);
    await menu(name).press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await visible(page.getByRole('button', { name: 'Übung entfernen' })).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(visible(page.getByText(`„${name}“ entfernen?`))).toBeFocused();
  };
  const confirm = visible(page.getByRole('button', { name: 'Entfernen', exact: true }));

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`workout/${workout.id}`);

    // Sofort doppelt geklickt: Die Rückfrage bleibt, die Übung auch.
    for (const gap of GAPS) {
      for (const count of [2, 3]) {
        await askRemove('E2E Klick C');
        await multiClick(page, confirm, count, gap, advance);
        await expect(visible(page.getByText('„E2E Klick C“ entfernen?'))).toBeVisible();
        await visible(page.getByRole('button', { name: 'Behalten' })).click();
      }
    }

    // Nach der Wartezeit: genau diese Übung geht, „Workout verwerfen“ rückt nach und bleibt zu.
    for (const [name, gap, count] of [
      ['E2E Klick C', 80, 2],
      ['E2E Klick B', 150, 3],
    ] as const) {
      await askRemove(name);
      await advance(600);
      await multiClick(page, confirm, count, gap, advance);
      await expect(menu(name)).toHaveCount(0);
      await expect(discardQuestion(page)).toHaveCount(0);
      await expect(discardButton(page)).toBeVisible();
    }
    await expect(menu('E2E Klick A')).toBeVisible();
    await expect
      .poll(async () => {
        const saved = await call<{ exercises: unknown[] }>(page, 'GET', `/workouts/${workout.id}`);
        return saved.exercises.length;
      })
      .toBe(1);
    await call(page, 'PUT', `/workouts/${workout.id}`, content);
  }
  expect(deleted).toEqual([]);
});

test('Fokus bleibt nach dem Entfernen und Löschen auf der Seite', async ({ page }) => {
  const account = await confirmedAccount('Fina Fokus');
  await signIn(page, account);
  const { exercise, workout, startedAt } = await startedWorkout(page, 'E2E Leer A');
  const second = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Leer B' } },
    exerciseType: 'weight_reps',
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Leer',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [block(exercise.id, [set(false)]), block(second.id, [set(false)])],
  });
  await page.goto(`workout/${workout.id}`);
  const removeEmpty = async (name: string) => {
    await visible(page.getByRole('button', { name: `Optionen für ${name}` })).press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await visible(page.getByRole('button', { name: 'Übung entfernen' })).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await removeEmpty('E2E Leer A');
  await expect(
    visible(page.getByRole('button', { name: 'Optionen für E2E Leer B' })),
  ).toBeFocused();
  await removeEmpty('E2E Leer B');
  await expect(visible(page.getByRole('button', { name: '+ Übung hinzufügen' }))).toBeFocused();

  await call(page, 'POST', '/routine-folders', { name: 'Weg', position: 0 });
  await page.goto('routinen');
  await visible(page.getByRole('button', { name: 'Ordner Weg: Aktionen' })).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await visible(page.getByRole('button', { name: 'Löschen' })).press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await confirmClick(visible(page.getByRole('button', { name: 'Ordner löschen' })));
  await expect(visible(page.getByText('Weg', { exact: true }))).toHaveCount(0);
  await expect(visible(page.getByRole('button', { name: 'Neuer Ordner' }))).toBeFocused();
});

/** Schnelle Folge an derselben Stelle, mit dem Finger oder der Maus. */
async function burst(
  page: Page,
  point: { x: number; y: number },
  pointer: 'touch' | 'mouse',
  count: number,
  gap: number,
) {
  for (let index = 1; index <= count; index += 1) {
    if (pointer === 'touch') await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y, { clickCount: index });
    if (index < count) await page.waitForTimeout(gap);
  }
}

async function pointOn(target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error('Ziel nicht sichtbar');
  return { x: box.x + 30, y: box.y + box.height / 2 };
}

const SCREENS = [
  { width: 320, height: 640 },
  { width: 390, height: 740 },
  { width: 412, height: 839 },
];

test('Schnelles Tippen auf „Workout verwerfen“ löscht nie, auch langsamer als ein Doppelklick', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { workout } = await threeExercises(page, 'Toni Tipp');
  const deleted = deletions(page);
  const discard = discardButton(page);
  const question = discardQuestion(page);

  for (const screen of SCREENS) {
    await page.setViewportSize(screen);
    await page.goto(`workout/${workout.id}`);
    for (const pointer of ['touch', 'mouse'] as const) {
      for (const gap of [150, 250, 300, 450]) {
        // Fünf Drücke: Der dritte und vierte stecken darin, jedes DELETE wird mitgezählt.
        await discard.evaluate((node) => {
          node.scrollIntoView({ block: 'end' });
        });
        await burst(page, await pointOn(discard), pointer, 5, gap);
        await expect(question).toBeInViewport({ ratio: 1 });
        await page.waitForTimeout(600);
        await visible(page.getByRole('button', { name: 'Behalten' })).click();
        await expect(question).toHaveCount(0);
        expect(deleted, `${String(screen.width)} ${pointer} ${String(gap)} ms`).toEqual([]);
      }
    }
  }

  // Ein einzelner zu früher Druck, dann einer nach Ruhe: genau ein DELETE.
  await discard.click();
  const confirm = visible(page.getByRole('button', { name: 'Verwerfen', exact: true }));
  await page.waitForTimeout(200);
  await confirm.click();
  await page.waitForTimeout(550);
  expect(deleted).toEqual([]);
  await confirm.click();
  await expect.poll(() => deleted.length).toBe(1);
  await page.waitForTimeout(600);
  expect(deleted).toHaveLength(1);
});

test('Eigene Übung: Mehrfachklick im Menü löscht nicht', async ({ page }) => {
  await signIn(page, await confirmedAccount('Ewa Eigen'));
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Eigene' } },
    exerciseType: 'weight_reps',
  });
  const deleted = deletions(page);
  const options = visible(page.getByRole('button', { name: 'Optionen für die Übung' }));
  const question = visible(page.getByText('„E2E Eigene“ löschen?', { exact: false }));

  for (const width of [320, 390, 440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`uebung/${exercise.id}`);
    for (const count of [2, 3]) {
      for (const gap of [80, 250]) {
        await options.click();
        const item = visible(page.getByRole('button', { name: 'Löschen', exact: true }));
        await expect(item).toBeVisible();
        // Das Blatt fährt ein, erst dann steht der Eintrag.
        await page.waitForTimeout(400);
        await burst(page, await pointOn(item), count === 2 ? 'touch' : 'mouse', count, gap);
        await expect(question).toBeVisible();
        // Was unter dem Blatt lag (z. B. „Zu Routine hinzufügen“), darf offen sein.
        await page.goto(`uebung/${exercise.id}`);
        expect(deleted).toEqual([]);
      }
    }
  }

  await options.click();
  await visible(page.getByRole('button', { name: 'Löschen', exact: true })).click();
  await expect(question).toBeFocused();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(options).toBeFocused();
  await options.click();
  await visible(page.getByRole('button', { name: 'Löschen', exact: true })).click();
  await expect(question).toBeFocused();
  await page.waitForTimeout(600);
  await burst(
    page,
    await pointOn(visible(page.getByRole('button', { name: 'Übung löschen' }))),
    'mouse',
    2,
    80,
  );
  await expect(page).toHaveURL(/\/uebungen$/);
  expect(deleted).toHaveLength(1);
});

test('Die Sperre startet bei jedem abgewiesenen Tipp neu', async ({ page }) => {
  const { workout } = await threeExercises(page, 'Nora Neustart');
  const deleted = deletions(page);
  await page.goto(`workout/${workout.id}`);
  await discardButton(page).click();
  await expect(discardQuestion(page)).toBeFocused();
  const confirm = visible(page.getByRole('button', { name: 'Verwerfen', exact: true }));
  // Direkt auf „Verwerfen“, viermal mit 300 ms: Ohne Neustart zählte schon der dritte.
  // `tap` sucht den Button jedes Mal neu, die Seite rollt nach dem Öffnen noch nach.
  const hits: string[] = [];
  await page.exposeFunction('gedrueckt', (label: string) => hits.push(label));
  await confirm.evaluate((node) => {
    node.addEventListener('click', () => {
      void (window as unknown as { gedrueckt: (label: string) => void }).gedrueckt('Verwerfen');
    });
  });
  for (let tap = 0; tap < 4; tap += 1) {
    if (tap > 0) await page.waitForTimeout(300);
    // Schon gelöscht: nicht auf den verschwundenen Button warten, unten fällt der Test.
    if (deleted.length > 0) break;
    await confirm.tap();
  }
  await page.waitForTimeout(100);
  expect(deleted).toEqual([]);
  // Alle vier haben den Button getroffen, sonst sagte der Test nichts.
  await expect.poll(() => hits.length).toBe(4);
  await expect(discardQuestion(page)).toBeVisible();
});

test('Früh gedrückte Leertaste bestätigt beim Loslassen nicht', async ({ page }) => {
  const { workout } = await threeExercises(page, 'Lea Leer');
  const deleted = deletions(page);
  await page.goto(`workout/${workout.id}`);
  await discardButton(page).press('Enter');
  await expect(discardQuestion(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.down(' ');
  await page.waitForTimeout(1000);
  await page.keyboard.up(' ');
  await page.waitForTimeout(300);
  expect(deleted).toEqual([]);
  // Danach wirkt ein gewöhnlicher Druck.
  await page.waitForTimeout(600);
  await page.keyboard.press(' ');
  await expect.poll(() => deleted.length).toBe(1);
});
