import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  API,
  call,
  collectErrors,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  mailSubjects,
  signIn,
  visible,
  confirmClick,
} from './helpers.ts';

test('Moderation: Kommentar ausblenden, Konto sperren und Sperre aufheben', async ({ browser }) => {
  const suffix = randomBytes(3).toString('hex');
  const rita = await confirmedAccount('Rita Meldet');
  const sam = await confirmedAccount('Sam Spam');
  const ada = await confirmedAccount('Ada Admin');
  grantRole(ada.email, 'admin');

  // Rita: öffentliches Profil mit einem Workout.
  const ritaPage = await (await browser.newContext()).newPage();
  await signIn(ritaPage, rita);
  await expect(ritaPage).toHaveURL(/\/app\/$/);
  await call(ritaPage, 'PUT', '/profile', {
    username: `rita_${suffix}`,
    displayName: 'Rita Meldet',
    privacy: 'public',
  });
  const exercise = await call<{ id: string }>(ritaPage, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Rudern' } },
    exerciseType: 'weight_reps',
  });
  const started = await call<{ id: string; startedAt: string }>(ritaPage, 'POST', '/workouts', {
    name: 'Zug',
  });
  await call(ritaPage, 'PUT', `/workouts/${started.id}`, {
    name: 'Zug',
    startedAt: started.startedAt,
    exercises: [
      {
        exerciseId: exercise.id,
        sets: [{ metrics: { weight_kg: 40, reps: 10 }, completed: true }],
      },
    ],
  });
  await call(ritaPage, 'POST', `/workouts/${started.id}/finish`, {});

  // Sam kommentiert Spam, Rita meldet Kommentar und Profil.
  const samPage = await (await browser.newContext()).newPage();
  await signIn(samPage, sam);
  await expect(samPage).toHaveURL(/\/app\/$/);
  await call(samPage, 'PUT', '/profile', {
    username: `sam_${suffix}`,
    displayName: 'Sam Spam',
    privacy: 'public',
  });
  const comment = await call<{ id: string }>(samPage, 'POST', `/workouts/${started.id}/comments`, {
    body: 'Kauf billige Proteine!',
  });
  await call(ritaPage, 'POST', '/reports', {
    targetType: 'comment',
    targetId: comment.id,
    reason: 'Spam oder Werbung',
  });

  // Ada: Admin mit Zwei-Faktor, Kommentar ausblenden.
  const adaPage = await (await browser.newContext()).newPage();
  const errors = collectErrors(adaPage);
  await signIn(adaPage, ada);
  await expect(adaPage).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(adaPage, ada.password);
  await expect(adaPage).toHaveURL(/\/admin\/uebungen$/);
  await visible(adaPage.getByRole('button', { name: 'Meldungen' })).click();
  await expect(visible(adaPage.getByText('Kauf billige Proteine!'))).toBeVisible();
  await visible(
    adaPage.getByRole('button', { name: /^Kommentar von @sam_.+ ausblenden$/ }),
  ).click();
  // Begründung geht per Mail an Sam (#115), vorausgefüllt mit dem Text der Meldung.
  const reason = visible(adaPage.getByLabel('Begründung'));
  await expect(reason).toHaveValue('Spam oder Werbung');
  await reason.fill('Werbung für fremde Angebote');
  await confirmClick(
    visible(adaPage.getByRole('button', { name: 'Kommentar ausblenden', exact: true })),
  );
  await expect(visible(adaPage.getByText('Keine Meldungen.'))).toBeVisible();
  expect(await mailSubjects(sam.email, 2)).toContain('Dein Kommentar wurde ausgeblendet');
  expect(await mailSubjects(rita.email, 2)).toContain('Deine Meldung wurde geprüft');
  const forRita = await call<{ id: string }[]>(ritaPage, 'GET', `/workouts/${started.id}/comments`);
  expect(forRita).toEqual([]);

  // Profil gemeldet: Ada sperrt, Sams Sitzung endet sofort.
  await call(ritaPage, 'POST', '/reports', {
    targetType: 'user',
    targetId: (await call<{ userId: string }>(samPage, 'GET', '/profile')).userId,
    reason: 'Wiederholt Spam',
  });
  await adaPage.reload();
  await visible(
    adaPage.getByRole('button', { name: new RegExp(`^@sam_${suffix} sperren `) }),
  ).click();
  await confirmClick(visible(adaPage.getByRole('button', { name: 'Konto sperren' })));
  await expect(visible(adaPage.getByText('Keine Meldungen.'))).toBeVisible();
  expect((await samPage.request.get(`${API}/me`)).status()).toBe(401);

  // Sperre aufheben.
  await visible(adaPage.getByRole('button', { name: 'Sperren', exact: true })).click();
  await expect(adaPage).toHaveURL(/\/admin\/sperren$/);
  await expect(visible(adaPage.getByText('Wiederholt Spam', { exact: false }))).toBeVisible();
  // Kurz nach dem Verschwinden einer Zeile nehmen Listen nichts an.
  await adaPage.waitForTimeout(600);
  await visible(
    adaPage.getByRole('button', { name: `Sperre von @sam_${suffix} aufheben` }),
  ).click();
  await expect(visible(adaPage.getByText('Kein Konto gesperrt.'))).toBeVisible();

  expect(errors).toEqual([]);
});
