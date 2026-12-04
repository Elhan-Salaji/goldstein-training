import { expect, test } from '@playwright/test';
import {
  call,
  collectErrors,
  confirmedAccount,
  grantRole,
  signIn,
  totp,
  visible,
} from './helpers.ts';

// Muss zur Version in packages/contracts/src/trainer.ts passen.
const CONSENT_VERSION = '2026-12-04';

test('Trainer: Zwei-Faktor, Anfrage annehmen, Workout mit Feedback, Routine zuweisen, beenden', async ({
  browser,
}) => {
  const client = await confirmedAccount('Kim Kunde');
  const trainer = await confirmedAccount('Tara Trainerin');
  grantRole(trainer.email, 'trainer');
  // Admin, um eine gemeinsame Übung anzulegen. In der CI gibt es keinen wger-Import.
  grantRole(trainer.email, 'admin');

  const trainerPage = await (await browser.newContext()).newPage();
  const errors = collectErrors(trainerPage);
  // Trainer landen im Browser im Trainer-Bereich, ohne Zwei-Faktor erst in der Einrichtung.
  await signIn(trainerPage, trainer);
  await expect(trainerPage).toHaveURL(/\/trainer\/zwei-faktor$/);
  await visible(trainerPage.getByLabel('Passwort', { exact: true })).fill(trainer.password);
  await visible(trainerPage.getByRole('button', { name: 'Weiter' })).click();
  const secret = await visible(trainerPage.getByText(/^[A-Z2-7]{16,}$/)).innerText();
  await visible(trainerPage.getByLabel('Code aus der App', { exact: true })).fill(totp(secret));
  await visible(trainerPage.getByRole('button', { name: 'Aktivieren' })).click();
  await expect(trainerPage).toHaveURL(/\/trainer$/);
  await expect(visible(trainerPage.getByText('Keine offenen Anfragen.'))).toBeVisible();

  const exercise = await call<{ id: string }>(trainerPage, 'POST', '/admin/exercises', {
    translations: { de: { name: 'E2E Kniebeuge' } },
    exerciseType: 'weight_reps',
  });

  // Kunde: ein abgeschlossenes Workout und die Anfrage an die Trainerin.
  const clientPage = await (await browser.newContext()).newPage();
  await signIn(clientPage, client);
  await expect(clientPage).toHaveURL(/\/app\/$/);
  const started = await call<{ id: string; startedAt: string }>(clientPage, 'POST', '/workouts', {
    name: 'Beintag',
  });
  await call(clientPage, 'PUT', `/workouts/${started.id}`, {
    name: 'Beintag',
    startedAt: started.startedAt,
    exercises: [
      {
        exerciseId: exercise.id,
        sets: [{ metrics: { weight_kg: 100, reps: 5 }, completed: true }],
      },
    ],
  });
  await call(clientPage, 'POST', `/workouts/${started.id}/finish`, {});
  await call(clientPage, 'POST', '/trainer-links', {
    trainerEmail: trainer.email,
    consentVersion: CONSENT_VERSION,
  });

  // Trainerin nimmt an und öffnet den Kunden.
  await trainerPage.reload();
  await visible(
    trainerPage.getByRole('button', { name: 'Anfrage von Kim Kunde annehmen' }),
  ).click();
  await visible(trainerPage.getByRole('link', { name: /Kim Kunde/ })).click();
  await expect(trainerPage).toHaveURL(/\/trainer\/kunde\/[0-9a-f-]{36}$/);
  await expect(visible(trainerPage.getByRole('heading', { name: 'Kim Kunde' }))).toBeVisible();

  // Workout ansehen und Feedback geben.
  await visible(trainerPage.getByRole('link', { name: /Beintag/ })).click();
  await expect(visible(trainerPage.getByText('Workout des Kunden'))).toBeVisible();
  await expect(visible(trainerPage.getByText(/1 Satz: 100 × 5/))).toBeVisible();
  const field = visible(trainerPage.getByLabel('Dein Feedback', { exact: true }));
  await field.fill('Saubere Tiefe, nächstes Mal 102,5 kg.');
  await visible(trainerPage.getByRole('button', { name: 'Feedback senden' })).click();
  // Erst wenn die API geantwortet hat, ist das Feld wieder leer.
  await expect(field).toHaveValue('');
  await expect(
    visible(trainerPage.getByText('Saubere Tiefe, nächstes Mal 102,5 kg.')),
  ).toBeVisible();
  const feedback = await call<{ body: string; trainerName: string }[]>(
    clientPage,
    'GET',
    `/workouts/${started.id}/feedback`,
  );
  expect(feedback).toEqual([
    expect.objectContaining({
      body: 'Saubere Tiefe, nächstes Mal 102,5 kg.',
      trainerName: 'Tara Trainerin',
    }),
  ]);

  // Routine zuweisen.
  await visible(trainerPage.getByRole('link', { name: '← Zum Kunden' })).click();
  await visible(trainerPage.getByRole('button', { name: 'Routine zuweisen' })).click();
  await visible(trainerPage.getByLabel('Name', { exact: true })).fill('Plan Woche 1');
  await visible(trainerPage.getByRole('button', { name: '+ Übung hinzufügen' })).click();
  await visible(trainerPage.getByLabel('Übung suchen', { exact: true })).fill('E2E Knie');
  await visible(trainerPage.getByRole('button', { name: /^E2E Kniebeuge/ })).click();
  await visible(trainerPage.getByRole('button', { name: 'Zuweisen' })).click();
  await expect(trainerPage).toHaveURL(/\/trainer\/kunde\/[0-9a-f-]{36}$/);
  await expect(visible(trainerPage.getByText('Plan Woche 1'))).toBeVisible();
  const routines = await call<{ name: string; assignedByTrainer: boolean }[]>(
    clientPage,
    'GET',
    '/routines',
  );
  expect(routines).toEqual([
    expect.objectContaining({ name: 'Plan Woche 1', assignedByTrainer: true }),
  ]);

  // Verbindung beenden: Danach ist der Kunde weg.
  await visible(trainerPage.getByRole('button', { name: 'Verbindung beenden' })).click();
  await visible(trainerPage.getByRole('button', { name: 'Beenden' })).click();
  await expect(trainerPage).toHaveURL(/\/trainer$/);
  await expect(visible(trainerPage.getByText(/Noch keine Kunden/))).toBeVisible();

  expect(errors).toEqual([]);
});
