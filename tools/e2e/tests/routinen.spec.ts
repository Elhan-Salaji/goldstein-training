import { expect, test } from '@playwright/test';
import { call, collectErrors, confirmedAccount, signIn, visible, confirmClick } from './helpers.ts';

test('Favoriten und Routinen-Ordner: markieren, Ordner anlegen, verschieben, kopieren, löschen', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Fia Favorit');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);

  // Eigene Übung: In der CI gibt es keinen wger-Import.
  const exercise = await call<{ id: string }>(page, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Ausfallschritt' } },
    exerciseType: 'weight_reps',
  });
  await page.goto(`uebung/${exercise.id}`);
  await visible(page.getByRole('button', { name: 'Als Favorit markieren' })).click();
  await expect(
    visible(page.getByRole('button', { name: 'Aus den Favoriten entfernen' })),
  ).toBeVisible();
  const favorites = await call<{ total: number }>(page, 'GET', '/exercises?favorites=true');
  expect(favorites.total).toBe(1);

  const routine = await call<{ id: string }>(page, 'POST', '/routines', {
    name: 'Beintag',
    exercises: [{ exerciseId: exercise.id, sets: [] }],
  });
  await page.goto('routinen');

  // Ordner anlegen und die Routine hineinschieben.
  await visible(page.getByRole('button', { name: 'Neuer Ordner' })).click();
  await visible(page.getByLabel('Name des Ordners', { exact: true })).fill('Beine');
  await visible(page.getByRole('button', { name: 'Speichern' })).click();
  await expect(visible(page.getByRole('heading', { name: 'Beine' }))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Beintag: Aktionen' })).click();
  await visible(page.getByRole('button', { name: 'In Ordner verschieben' })).click();
  await visible(page.getByRole('radio', { name: 'Beine', exact: true })).click();
  await expect
    .poll(
      async () =>
        (await call<{ folderId: string | null }>(page, 'GET', `/routines/${routine.id}`)).folderId,
    )
    .not.toBeNull();

  // Kopieren: Die Kopie liegt im selben Ordner.
  await visible(page.getByRole('button', { name: 'Beintag: Aktionen' })).click();
  await visible(page.getByRole('button', { name: 'Kopieren' })).click();
  await expect(visible(page.getByText('Beintag (Kopie)'))).toBeVisible();

  // Umbenennen und löschen: Die Routinen bleiben, jetzt ohne Ordner.
  await visible(page.getByRole('button', { name: 'Ordner Beine: Aktionen' })).click();
  await visible(page.getByRole('button', { name: 'Umbenennen' })).click();
  await visible(page.getByLabel('Neuer Name', { exact: true })).fill('Unterkörper');
  await visible(page.getByRole('button', { name: 'Speichern' })).click();
  await expect(visible(page.getByRole('heading', { name: 'Unterkörper' }))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Ordner Unterkörper: Aktionen' })).click();
  await visible(page.getByRole('button', { name: 'Löschen' })).click();
  await confirmClick(visible(page.getByRole('button', { name: 'Ordner löschen' })));
  await expect(page.getByRole('heading', { name: 'Unterkörper' })).toHaveCount(0);
  const routines = await call<{ name: string; folderId: string | null }[]>(
    page,
    'GET',
    '/routines',
  );
  expect(routines.map((entry) => entry.name).sort()).toEqual(['Beintag', 'Beintag (Kopie)']);
  expect(routines.map((entry) => entry.folderId)).toEqual([null, null]);

  expect(errors).toEqual([]);
});

test('Notizfeld ist leer eine Zeile hoch und wächst mit dem Text (#140)', async ({ page }) => {
  const errors = collectErrors(page);
  const account = await confirmedAccount('Nora Notiz');
  await signIn(page, account);
  await page.goto('routinen/neu');

  const notes = visible(page.getByLabel('Notiz (optional)', { exact: true }));
  const name = visible(page.getByLabel('Name', { exact: true }));
  const height = async () => (await notes.boundingBox())?.height ?? 0;
  const single = (await name.boundingBox())?.height ?? 0;
  expect(single).toBeGreaterThan(0);
  expect(await height()).toBeCloseTo(single, 0);

  // Drei Zeilen sind gut zwei Zeilenhöhen mehr. Unter Linux sind Zeilen etwas niedriger als unter macOS.
  await notes.fill('Zeile eins\nZeile zwei\nZeile drei');
  await expect.poll(height).toBeGreaterThan(single + 20);

  // Zurück auf eine Zeile, wenn der Text wieder weg ist.
  await notes.fill('');
  await expect.poll(height).toBeCloseTo(single, 0);
  expect(errors).toEqual([]);
});
