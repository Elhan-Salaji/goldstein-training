/** Rückfragen im laufenden Workout (#220): Abbruch per Knopf und Escape, Bestätigung. */
import { expect, type Page, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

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
  await visible(page.getByRole('button', { name: 'Trotzdem beenden' })).click();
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
  await visible(page.getByRole('button', { name: 'Entfernen', exact: true })).click();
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
  await confirm.click();
  await expect(question('E2E Zwei')).toHaveCount(0);
  await expect(question('E2E Eins')).toBeVisible();
  await expect(add).toBeFocused();
  await confirm.click();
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
  await visible(page.getByRole('button', { name: 'Entfernen', exact: true })).click();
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
