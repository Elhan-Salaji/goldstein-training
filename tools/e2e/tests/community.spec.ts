import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  API,
  call,
  collectErrors,
  confirmedAccount,
  signIn,
  visible,
  confirmClick,
} from './helpers.ts';

test('Community: Profil anlegen, suchen, folgen, Feed, Like, Kommentar, Sichtbarkeit', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const suffix = randomBytes(3).toString('hex');
  const anna = await confirmedAccount('Anna Aktiv');
  const ben = await confirmedAccount('Ben Neugierig');

  // Anna: öffentliches Profil und ein abgeschlossenes Workout (über die API).
  const annaPage = await (await browser.newContext()).newPage();
  const annaErrors = collectErrors(annaPage);
  await signIn(annaPage, anna);
  await expect(annaPage).toHaveURL(/\/app\/$/);
  await call(annaPage, 'PUT', '/profile', {
    username: `anna_${suffix}`,
    displayName: 'Anna Aktiv',
    privacy: 'public',
  });
  const exercise = await call<{ id: string }>(annaPage, 'POST', '/exercises', {
    translations: { de: { name: 'E2E Klimmzug' } },
    exerciseType: 'weight_reps',
  });
  const started = await call<{ id: string; startedAt: string }>(annaPage, 'POST', '/workouts', {
    name: 'Rücken',
  });
  await call(annaPage, 'PUT', `/workouts/${started.id}`, {
    name: 'Rücken',
    notes: 'Schulter zwickt',
    startedAt: started.startedAt,
    exercises: [
      { exerciseId: exercise.id, sets: [{ metrics: { weight_kg: 10, reps: 6 }, completed: true }] },
    ],
  });
  await call(annaPage, 'POST', `/workouts/${started.id}/finish`, {});

  // Ben: Profil über die Oberfläche anlegen.
  const benPage = await (await browser.newContext()).newPage();
  const benErrors = collectErrors(benPage);
  await signIn(benPage, ben);
  await expect(benPage).toHaveURL(/\/app\/$/);
  await visible(benPage.getByRole('tab', { name: /Community/ })).click();
  await visible(benPage.getByRole('button', { name: 'Profil anlegen' })).click();
  await visible(benPage.getByLabel('Nutzername', { exact: true })).fill(`ben_${suffix}`);
  await visible(benPage.getByRole('radio', { name: /Nur Follower/ })).click();
  await visible(benPage.getByRole('button', { name: 'Profil anlegen' })).click();
  await expect(visible(benPage.getByRole('button', { name: 'Personen suchen' }))).toBeVisible();

  // Suchen, Profil öffnen, folgen (öffentlich: sofort angenommen).
  await visible(benPage.getByRole('button', { name: 'Personen suchen' })).click();
  await visible(benPage.getByLabel('Name oder Nutzername', { exact: true })).fill(`anna_${suffix}`);
  await visible(benPage.getByRole('link', { name: 'Profil von Anna Aktiv' })).click();
  await expect(
    visible(benPage.getByText('Öffentliches Profil: Folgen geht ohne Bestätigung.')),
  ).toBeVisible();
  await visible(benPage.getByRole('button', { name: 'Folgen' })).click();
  await expect(visible(benPage.getByRole('button', { name: 'Entfolgen' }))).toBeVisible();

  // Feed: Annas Workout ohne Notiz, Like und Kommentar.
  await benPage.goto('community');
  await expect(visible(benPage.getByRole('heading', { name: 'Rücken' }))).toBeVisible();
  await expect(benPage.getByText('Schulter zwickt')).toHaveCount(0);
  // Das Herz schaltet sofort um. Wo danach der Serverstand zählt, auf die Antwort dieser Anfrage
  // warten, und auf keine andere: Unter Last kommt die vorige erst später an.
  const liked = (method: 'PUT' | 'DELETE') =>
    benPage.waitForResponse(
      (response) => response.url().endsWith('/like') && response.request().method() === method,
    );
  const like = visible(benPage.getByRole('button', { name: 'Gefällt mir, 0' }));
  const first = liked('PUT');
  await like.click();
  await expect(visible(benPage.getByRole('button', { name: 'Gefällt mir, 1' }))).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await first;
  await visible(benPage.getByRole('link', { name: 'Workout Rücken öffnen' })).click();
  await expect(benPage).toHaveURL(/\/community\/workout\/[0-9a-f-]{36}$/);

  // Doppelklick bei langsamem Netz: eine Anfrage, Oberfläche und Server gleich (#220).
  const sent: string[] = [];
  await benPage.route('**/like', async (route) => {
    sent.push(route.request().method());
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  const likeUrl = `/community/workouts/${started.id}`;
  const answered = liked('DELETE');
  await visible(benPage.getByRole('button', { name: /^Gefällt mir, / })).dblclick();
  await answered;
  expect(sent.filter((method) => method !== 'OPTIONS')).toEqual(['DELETE']);
  await expect(visible(benPage.getByRole('button', { name: 'Gefällt mir, 0' }))).toBeVisible();
  expect((await call<{ likes: number }>(benPage, 'GET', likeUrl)).likes).toBe(0);
  await benPage.unroute('**/like');
  const again = liked('PUT');
  await visible(benPage.getByRole('button', { name: 'Gefällt mir, 0' })).click();
  await expect(visible(benPage.getByRole('button', { name: 'Gefällt mir, 1' }))).toBeVisible();
  await again;
  await visible(benPage.getByLabel('Kommentar', { exact: true })).fill('Starke Klimmzüge!');
  await visible(benPage.getByRole('button', { name: 'Senden' })).click();
  await expect(visible(benPage.getByText('Starke Klimmzüge!'))).toBeVisible();

  const forAnna = await call<{ likes: number; comments: number }>(
    annaPage,
    'GET',
    `/community/workouts/${started.id}`,
  );
  expect(forAnna).toMatchObject({ likes: 1, comments: 1 });

  // Kommentar löschen fragt nach. Den Schutz gegen Mehrfachklick prüft rueckfragen.spec.ts.
  const deleted: string[] = [];
  benPage.on('request', (request) => {
    if (request.method() === 'DELETE') deleted.push(request.url());
  });
  const removeComment = visible(
    benPage.getByRole('button', { name: 'Kommentar von Ben Neugierig löschen' }),
  );
  const commentQuestion = visible(benPage.getByText(/^Kommentar von Ben Neugierig löschen\?/));
  const confirmComment = visible(benPage.getByRole('button', { name: 'Kommentar löschen' }));
  await removeComment.click();
  await expect(commentQuestion).toBeFocused();
  await visible(benPage.getByRole('button', { name: 'Behalten' })).click();
  await expect(removeComment).toBeFocused();
  expect(deleted).toEqual([]);
  // Direkt nach „Behalten“ nimmt die Liste kurz nichts an.
  await benPage.waitForTimeout(600);
  await removeComment.click();
  await confirmClick(confirmComment);
  await expect(benPage.getByText('Starke Klimmzüge!')).toHaveCount(0);
  expect(deleted).toHaveLength(1);

  // Anna stellt das Workout in der Zusammenfassung auf „Nur ich“, Ben sieht es nicht mehr.
  await annaPage.goto(`workout/${started.id}/zusammenfassung`);
  await visible(annaPage.getByRole('button', { name: 'Sichtbarkeit ändern' })).click();
  await visible(annaPage.getByRole('radio', { name: 'Nur ich' })).click();
  await expect(visible(annaPage.getByText('Nur ich'))).toBeVisible();
  await expect
    .poll(async () =>
      (await benPage.request.get(`${API}/community/workouts/${started.id}`)).status(),
    )
    .toBe(404);

  // Follower entfernen fragt nach.
  await annaPage.goto('community/follower');
  const removeFollower = visible(
    annaPage.getByRole('button', { name: 'Ben Neugierig als Follower entfernen' }),
  );
  const confirmFollower = visible(
    annaPage.getByRole('button', { name: 'Follower entfernen', exact: true }),
  );
  await removeFollower.click();
  await visible(annaPage.getByRole('button', { name: 'Behalten' })).click();
  await expect(removeFollower).toBeFocused();
  expect(await call<unknown[]>(annaPage, 'GET', '/followers')).toHaveLength(1);
  await annaPage.waitForTimeout(600);
  await removeFollower.click();
  await confirmClick(confirmFollower);
  await expect(visible(annaPage.getByText('Dir folgt noch niemand.'))).toBeVisible();

  // Blockieren fragt nach.
  const annaId = (await call<{ userId: string }>(annaPage, 'GET', '/profile')).userId;
  await benPage.goto(`community/person/${annaId}`);
  const askBlock = async () => {
    await visible(
      benPage.getByRole('button', { name: 'Weitere Aktionen: Melden, Blockieren' }),
    ).click();
    await visible(benPage.getByRole('button', { name: 'Blockieren', exact: true })).click();
    await expect(visible(benPage.getByText(/^Anna Aktiv blockieren\?/))).toBeFocused();
  };
  const confirmBlock = visible(benPage.getByRole('button', { name: 'Blockieren', exact: true }));
  await askBlock();
  await visible(benPage.getByRole('button', { name: 'Abbrechen' })).click();
  expect(await call<unknown[]>(benPage, 'GET', '/blocks')).toHaveLength(0);
  await askBlock();
  await confirmClick(confirmBlock);
  // Direkt aufgerufen gibt es kein Zurück: dann zur Community.
  await expect(benPage).toHaveURL(/\/community$/);
  expect(await call<unknown[]>(benPage, 'GET', '/blocks')).toHaveLength(1);

  expect(annaErrors).toEqual([]);
  expect(benErrors).toEqual([]);
});
