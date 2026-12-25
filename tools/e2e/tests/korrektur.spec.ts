/**
 * Schmale Bildschirme und Überschriften (#209): Zahlenfelder und Titel bleiben
 * vollständig lesbar, jede Ansicht hat genau eine Überschrift erster Ordnung.
 */
import { expect, type Page, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible } from './helpers.ts';

const LONG_NAME = 'E2E Kniebeuge mit Langhantel und Rücklagenmessung im Kraftdreikampfrahmen';

/** Sichtbare h1; verdeckte Ansichten im Stapel zählen nicht. */
const headings = (page: Page) =>
  page.locator('h1:visible').filter({ hasNot: page.locator('[aria-hidden="true"]') });

const clipped = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('input')]
      .filter((input) => input.checkVisibility() && input.scrollWidth > input.clientWidth)
      .map(
        (input) =>
          `${input.getAttribute('aria-label') ?? ''}: ${input.value} ` +
          `${String(input.scrollWidth)} > ${String(input.clientWidth)}`,
      ),
  );

/** Felder, deren Zahl in den Innenabstand ragt, also enger ist als vorgesehen. */
const intoPadding = (page: Page) =>
  page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d');
    if (context === null) return ['kein Canvas'];
    return [...document.querySelectorAll('input')]
      .filter((input) => input.checkVisibility() && input.value !== '')
      .flatMap((input) => {
        const style = getComputedStyle(input);
        context.font = `${style.fontSize} ${style.fontFamily}`;
        const text = context.measureText(input.value).width;
        const box =
          input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return text > box ? [`${input.value}: ${String(text)} > ${String(box)}`] : [];
      });
  });

test('Schmal: Satzfelder und Titel sind vollständig lesbar, Rückfrage mit Fokus', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Nora Schmal');
  await signIn(page, account);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: LONG_NAME } },
    exerciseType: 'weight_reps',
  });
  const hold = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Halten' } },
    exerciseType: 'duration',
  });
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', {
    startedAt: new Date().toISOString(),
  });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: LONG_NAME,
    notes: '',
    startedAt: new Date().toISOString(),
    endedAt: null,
    exercises: [
      {
        exerciseId: exercise.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [
          { setType: 'normal', metrics: {}, completed: false },
          { setType: 'warmup', metrics: {}, completed: false },
        ],
      },
      {
        exerciseId: hold.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [{ setType: 'normal', metrics: {}, completed: false }],
      },
    ],
  });

  // 419 und 420: beide Seiten der Umbruchgrenze.
  for (const width of [320, 360, 419, 420]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`workout/${workout.id}`);
    for (const set of [1, 2]) {
      for (const [metric, value] of [
        ['kg', '222,25'],
        ['Wdh', '100'],
      ] as const) {
        const field = visible(
          page.getByLabel(`${metric} Satz ${String(set)} ${LONG_NAME}`, { exact: true }),
        );
        await field.fill(value);
        await field.blur();
      }
    }
    const time = visible(page.getByLabel('Zeit Satz 1 E2E Halten', { exact: true }));
    await time.fill('1:59:59');
    await time.blur();
    expect(await clipped(page)).toEqual([]);
    expect(await intoPadding(page), String(width)).toEqual([]);
    const title = visible(page.getByRole('heading', { level: 1, name: LONG_NAME }));
    // Nichts abgeschnitten: Der Inhalt ist nicht höher als sein Kasten.
    expect(
      await title.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          zuHoch: node.scrollHeight - node.clientHeight,
          zuBreit: node.scrollWidth - node.clientWidth,
          einzeilig: style.whiteSpace === 'nowrap',
          zeilenGrenze: style.getPropertyValue('-webkit-line-clamp'),
        };
      }),
    ).toEqual({ zuHoch: 0, zuBreit: 0, einzeilig: false, zeilenGrenze: 'none' });
    await expect(headings(page)).toHaveCount(1);
  }

  const discard = visible(page.getByRole('button', { name: 'Workout verwerfen' }));
  await discard.click();
  await expect(
    visible(page.getByText('Das Workout und alle Sätze werden gelöscht.', { exact: false })),
  ).toBeFocused();
  await expect(visible(page.getByRole('button', { name: 'Behalten' }))).toBeInViewport();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(discard).toBeFocused();

  for (const path of [
    './',
    'verlauf',
    'community',
    'uebungen',
    'profil',
    'konto',
    'koerpermasse',
    'mein-trainer',
    'routinen',
    'statistik',
    'meilensteine',
    'lizenzen',
    `uebung/${exercise.id}`,
  ]) {
    await page.goto(path);
    await expect(headings(page), path).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      path,
    ).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('Anmeldung leer abgesendet: deutsche Meldung, genau eine Überschrift', async ({ page }) => {
  await page.goto('anmelden');
  await visible(page.getByRole('button', { name: 'Anmelden', exact: true })).click();
  await expect(visible(page.getByText('Bitte gib eine gültige E-Mail-Adresse ein.'))).toBeVisible();
  for (const path of ['anmelden', 'registrieren', 'passwort-vergessen']) {
    await page.goto(path);
    await expect(headings(page), path).toHaveCount(1);
  }
});

test('Verspätetes „Letztes Mal“ lässt Fokus und Eingabe im Feld', async ({ page }) => {
  const account = await confirmedAccount('Uta Unterbrochen');
  await signIn(page, account);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });
  const startedAt = new Date(Date.now() - 86_400_000).toISOString();
  const earlier = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  await call(page, 'PUT', `/workouts/${earlier.id}`, {
    name: 'Rücken',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [
      {
        exerciseId: exercise.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [{ setType: 'normal', metrics: { weight_kg: 100, reps: 5 }, completed: true }],
      },
    ],
  });
  await call(page, 'POST', `/workouts/${earlier.id}/finish`, {});

  let deliver = () => {};
  const delayed = new Promise<void>((resolve) => {
    deliver = resolve;
  });
  await page.route('**/previous-sets?**', async (route) => {
    await delayed;
    await route.continue();
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('./');
  await visible(page.getByRole('button', { name: 'Leeres Workout starten' })).click();
  await visible(page.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(page.getByLabel('Übung suchen', { exact: true })).fill('E2E Rudern');
  await visible(page.getByRole('button', { name: /^E2E Rudern/ })).click();

  const weight = visible(page.getByLabel('kg Satz 1 E2E Rudern', { exact: true }));
  // Erst wenn die Übungsauswahl zu ist, sonst holt sie den Fokus zurück.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await weight.click();
  await page.keyboard.type('77');
  await expect(weight).toBeFocused();
  await expect(weight).toHaveValue('77');
  await expect(page.getByText('Letztes Mal: 100 × 5')).toHaveCount(0);
  deliver();
  await expect(visible(page.getByText('Letztes Mal: 100 × 5'))).toBeVisible();
  await expect(weight).toBeFocused();
  await expect(weight).toHaveValue('77');

  // Die Umbruchgrenze liegt bei 420 px: ab dort in der Spalte, darunter unter dem Satz.
  // Erst 420: So wartet jede Prüfung auf einen Wechsel und nicht auf den alten Stand.
  await page.setViewportSize({ width: 420, height: 740 });
  await expect(page.getByText('Letztes Mal: 100 × 5')).toHaveCount(0);
  await expect(visible(page.getByText('100 × 5', { exact: true }))).toBeVisible();
  await page.setViewportSize({ width: 412, height: 740 });
  await expect(visible(page.getByText('Letztes Mal: 100 × 5'))).toBeVisible();
});

test('Rückfrage aus einem Menü bekommt den Fokus und gibt ihn zurück', async ({ page }) => {
  const account = await confirmedAccount('Olaf Ordner');
  await signIn(page, account);
  await call(page, 'POST', '/routine-folders', { name: 'Beine', position: 0 });
  await page.goto('routinen');

  const menu = visible(page.getByRole('button', { name: 'Ordner Beine: Aktionen' }));
  // Mit der Tastatur: So hat der Menüknopf sicher den Fokus, den das Blatt zurückgeben will.
  await menu.press('Enter');
  // Erst das fertig eingeblendete Blatt hält den Fokus fest (role="dialog" kommt dann).
  await expect(page.getByRole('dialog')).toBeVisible();
  await visible(page.getByRole('button', { name: 'Löschen' })).press('Enter');
  const question = visible(page.getByText('Ordner „Beine“ löschen?', { exact: false }));
  // Erst wenn das Blatt weg ist, zeigt sich, ob der Fokus auf der Rückfrage bleibt.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(question).toBeFocused();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(menu).toBeFocused();

  // Zweiter Ordner bei offener Rückfrage: neue Frage mit Fokus (#220).
  await call(page, 'POST', '/routine-folders', { name: 'Arme', position: 1 });
  await page.reload();
  const ask = async (folder: string) => {
    await visible(page.getByRole('button', { name: `Ordner ${folder}: Aktionen` })).press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await visible(page.getByRole('button', { name: 'Löschen' })).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      visible(page.getByText(`Ordner „${folder}“ löschen?`, { exact: false })),
    ).toBeFocused();
  };
  await ask('Beine');
  await ask('Arme');
});

test('Routine bearbeiten: Zielwerte passen samt Innenabstand in die Felder', async ({ page }) => {
  const account = await confirmedAccount('Rosa Routine');
  await signIn(page, account);
  const create = (name: string, exerciseType: string) =>
    call<{ id: string }>(page, 'POST', '/exercises', {
      translations: { de: { name } },
      exerciseType,
    });
  const press = await create('E2E Beinpresse', 'weight_reps');
  const hold = await create('E2E Stütz', 'duration');
  const block = (exerciseId: string, targetMetrics: Record<string, number>) => ({
    exerciseId,
    supersetGroup: null,
    restSeconds: 3600,
    notes: '',
    sets: [{ setType: 'normal', targetMetrics }],
  });
  const routine = await call<{ id: string }>(page, 'POST', '/routines', {
    name: 'Breite',
    notes: '',
    folderId: null,
    exercises: [
      block(press.id, { weight_kg: 222.25, reps: 100 }),
      block(hold.id, { duration_s: 7199 }),
    ],
  });
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`routinen/${routine.id}`);
    const time = visible(page.getByLabel('Ziel Zeit Satz 1 E2E Stütz', { exact: true }));
    await expect(time).toHaveValue('119:59');
    await time.fill('1:59:59');
    await time.blur();
    expect(await clipped(page), String(width)).toEqual([]);
    expect(await intoPadding(page), String(width)).toEqual([]);
  }
});

test('Tippen direkt nach dem Antippen verliert keine Ziffer', async ({ page }) => {
  const account = await confirmedAccount('Tilda Tippt');
  await signIn(page, account);
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Schnell' } },
    exerciseType: 'weight_reps',
  });
  const startedAt = new Date().toISOString();
  const workout = await call<{ id: string }>(page, 'POST', '/workouts', { startedAt });
  await call(page, 'PUT', `/workouts/${workout.id}`, {
    name: 'Tempo',
    notes: '',
    startedAt,
    endedAt: null,
    exercises: [
      {
        exerciseId: exercise.id,
        supersetGroup: null,
        restSeconds: 90,
        notes: '',
        sets: [{ setType: 'normal', metrics: {}, completed: false }],
      },
    ],
  });
  await page.goto(`workout/${workout.id}`);
  const weight = visible(page.getByLabel('kg Satz 1 E2E Schnell', { exact: true }));
  await expect(weight).toBeVisible();

  // Wie auf einem ausgelasteten Gerät: Aufgeschobenes läuft erst nach dem ersten Anschlag.
  await page.evaluate(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) =>
      original(handler, delay === 0 ? 300 : delay, ...rest)) as typeof window.setTimeout;
  });
  await weight.click();
  await page.keyboard.type('7');
  await page.waitForTimeout(600);
  await page.keyboard.type('7');
  await expect(weight).toHaveValue('77');
  await expect(weight).toBeFocused();

  // Ohne Tippen bleibt es dabei: Antippen markiert den Wert, der nächste Anschlag ersetzt ihn.
  await weight.blur();
  await weight.click();
  await page.waitForTimeout(600);
  await page.keyboard.type('5');
  await expect(weight).toHaveValue('5');
});
