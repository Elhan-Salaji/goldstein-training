import { expect, test } from '@playwright/test';
import {
  call,
  collectErrors,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
  confirmClick,
} from './helpers.ts';

test('Trainer und Kunde: Anfrage mit Freigabe, Zwei-Faktor, Feedback, Routine, Beenden', async ({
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
  await enableTwoFactor(trainerPage, trainer.password);
  await expect(trainerPage).toHaveURL(/\/trainer$/);
  await expect(visible(trainerPage.getByText('Keine offenen Anfragen.'))).toBeVisible();

  const exercise = await call<{ id: string }>(trainerPage, 'POST', '/admin/exercises', {
    translations: { de: { name: 'E2E Kniebeuge' } },
    exerciseType: 'weight_reps',
  });

  // Kunde: ein abgeschlossenes Workout und die Anfrage an die Trainerin.
  const clientPage = await (await browser.newContext()).newPage();
  const clientErrors = collectErrors(clientPage);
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
  await clientPage.goto('mein-trainer');
  await visible(clientPage.getByLabel('E-Mail des Trainers', { exact: true })).fill(trainer.email);
  await expect(
    visible(clientPage.getByText(/^Ich gebe dem gewählten Trainer Einblick/)),
  ).toBeVisible();
  await expect(
    visible(clientPage.getByText(/^Schon ab der Anfrage seht ihr gegenseitig Name/)),
  ).toBeVisible();
  await expect(
    visible(clientPage.getByRole('link', { name: 'Datenschutzerklärung' })),
  ).toHaveAttribute('href', 'https://goldsteinpt.de/datenschutzerklarung/');
  await visible(clientPage.getByRole('button', { name: 'Anfragen und Daten freigeben' })).click();
  await expect(visible(clientPage.getByText('Angefragt', { exact: true }))).toBeVisible();
  await expect(visible(clientPage.getByRole('heading', { name: 'Tara Trainerin' }))).toBeVisible();
  await expect(
    visible(clientPage.getByText(/sieht dein Trainer deine Trainingsdaten\./)),
  ).toBeVisible();

  // Trainerin nimmt an und öffnet den Kunden.
  await trainerPage.reload();
  await expect(
    visible(trainerPage.getByText(/^Nimmst du an, .* behandle sie vertraulich\./)),
  ).toBeVisible();
  await visible(
    trainerPage.getByRole('button', { name: 'Anfrage von Kim Kunde annehmen' }),
  ).click();
  await visible(trainerPage.getByRole('link', { name: /Kim Kunde/ })).click();
  await expect(trainerPage).toHaveURL(/\/trainer\/kunde\/[0-9a-f-]{36}$/);
  await expect(visible(trainerPage.getByRole('heading', { name: 'Kim Kunde' }))).toBeVisible();
  // Monatsüberblick des Kunden mit Sätzen pro Muskelgruppe (#155).
  await expect(visible(trainerPage.getByText('Sätze pro Muskelgruppe'))).toBeVisible();
  await expect(
    visible(trainerPage.getByRole('button', { name: 'Vorheriger Monat' })),
  ).toBeVisible();

  // Workout ansehen und Feedback geben.
  await visible(trainerPage.getByRole('link', { name: /Beintag/ })).click();
  await expect(visible(trainerPage.getByText('Workout des Kunden'))).toBeVisible();
  await expect(visible(trainerPage.getByText(/1 Satz: 100 × 5/))).toBeVisible();
  const field = visible(trainerPage.getByLabel('Dein Feedback', { exact: true }));
  await field.fill('Saubere Tiefe, nächstes Mal 102,5 kg.');
  // Erst wenn die API geantwortet hat, ist das Feld wieder leer. Unter Last dauert das länger als
  // eine Erwartung wartet, deshalb auf die Antwort selbst warten.
  const sent = trainerPage.waitForResponse(
    (response) => response.url().endsWith('/feedback') && response.request().method() === 'POST',
  );
  await visible(trainerPage.getByRole('button', { name: 'Feedback senden' })).click();
  expect((await sent).ok()).toBe(true);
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

  const clientUrl = trainerPage.url();

  // Kunde sieht Feedback in der Zusammenfassung und die Routine als „Vom Trainer“.
  await clientPage.goto(`workout/${started.id}/zusammenfassung`);
  await expect(visible(clientPage.getByText('Feedback vom Trainer'))).toBeVisible();
  await expect(
    visible(clientPage.getByText('Saubere Tiefe, nächstes Mal 102,5 kg.')),
  ).toBeVisible();
  await clientPage.goto('routinen');
  await expect(visible(clientPage.getByText(/Vom Trainer/))).toBeVisible();

  // Kunde beendet die Verbindung und widerruft damit die Freigabe.
  await clientPage.goto('mein-trainer');
  await expect(visible(clientPage.getByText('Verbunden', { exact: true }))).toBeVisible();
  await visible(clientPage.getByRole('button', { name: 'Verbindung beenden …' })).click();
  await confirmClick(visible(clientPage.getByRole('button', { name: 'Beenden' })));
  await expect(
    visible(clientPage.getByRole('heading', { name: 'Trainer anfragen' })),
  ).toBeVisible();
  await trainerPage.goto('trainer');
  await expect(visible(trainerPage.getByText(/Noch keine Kunden/))).toBeVisible();
  // Danach sieht die Trainerin keine Daten mehr.
  await trainerPage.goto(clientUrl);
  await expect(visible(trainerPage.getByText('Kein aktiver Kunde'))).toBeVisible();

  expect(errors).toEqual([]);
  expect(clientErrors).toEqual([]);
});
