/**
 * Übungen des Trainers beim Kunden (#292): die Offline-Schicht der nativen App
 * gegen die laufende API, dazu die Web-App. SQLite und die Screens am Gerät
 * prüft dieser Test nicht.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { TRAINER_SHARING_CONSENT } from '../../../packages/contracts/src/trainer.ts';
import {
  API,
  call,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
} from './helpers.ts';

/*
 * Die Quellen der App gehören nicht zum TypeScript-Projekt der E2E-Tests, sie
 * werden deshalb zur Laufzeit geladen. Hier steht nur, was der Test braucht.
 */
type Network = <T>(method: string, path: string, body?: unknown) => Promise<T>;
interface Offline {
  createLocalApi: (options: {
    store: object;
    network: Network;
    newId: () => string;
  }) => (method: string, path: string, body?: unknown) => Promise<unknown>;
  MemoryStore: new () => object;
  syncOnce: (store: object, transport: object) => Promise<{ rejected: unknown[] }>;
  cacheReferencedExercises: (store: object, network: Network) => Promise<void>;
  ApiError: new (status: number, message: string) => Error;
}
interface Exercises {
  items: { name: string }[];
}
interface Detail {
  id: string;
  name: string;
  startedAt: string;
  exercises: { name: string; exerciseType: string; sets: { metrics: object }[] }[];
}

async function loadOffline(): Promise<Offline> {
  const files = [
    'offline/local-api.ts',
    'offline/store.ts',
    'offline/sync.ts',
    'offline/exercise-cache.ts',
    'lib/errors.ts',
  ];
  const modules = await Promise.all(
    files.map((file): Promise<object> => import(`../../../apps/app/src/${file}`)),
  );
  return Object.assign({}, ...modules) as Offline;
}

/** Wie `network` der App, mit dem Sitzungs-Cookie des Browsers. */
const networkOf =
  (page: Page, ApiError: Offline['ApiError']): Network =>
  async <T>(method: string, path: string, body?: unknown) => {
    const result = await page.evaluate(
      async ({ url, method, body }) => {
        const response = await fetch(url, {
          method,
          credentials: 'include',
          headers: body === undefined ? {} : { 'content-type': 'application/json' },
          body: body === undefined ? null : JSON.stringify(body),
        });
        return {
          status: response.status,
          json: response.status === 204 ? null : await response.json(),
        };
      },
      { url: API + path, method, body },
    );
    if (result.status >= 400) throw new ApiError(result.status, JSON.stringify(result.json));
    return result.json as T;
  };

const transportOf = (network: Network) => ({
  push: (changes: unknown[]) => network('POST', '/sync/push', { changes }),
  pull: (since: number, limit: number) =>
    network('GET', `/sync/pull?since=${String(since)}&limit=${String(limit)}`),
});

test('Trainer-Übung mit Dauer: Name, Typ, Sync, auch nach Löschen des Trainerkontos', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { ApiError, MemoryStore, createLocalApi, syncOnce, cacheReferencedExercises } =
    await loadOffline();
  const open = async () => (await browser.newContext()).newPage();
  const trainer = await confirmedAccount('Tina Trainerin');
  grantRole(trainer.email, 'trainer');
  const trainerPage = await open();
  await signIn(trainerPage, trainer);
  await expect(trainerPage).toHaveURL(/\/trainer\/zwei-faktor$/);
  await enableTwoFactor(trainerPage, trainer.password);
  await expect(trainerPage).toHaveURL(/\/trainer$/);

  const client = await confirmedAccount('Kim Kunde');
  const page = await open();
  await signIn(page, client);
  await expect(page).toHaveURL(/\/app\/$/);
  const link = await call<{ id: string }>(page, 'POST', '/trainer-links', {
    trainerEmail: trainer.email,
    consentVersion: TRAINER_SHARING_CONSENT.version,
  });
  await call(trainerPage, 'POST', `/trainer-links/${link.id}/accept`, {});
  const clientId = (await call<{ id: string }>(page, 'GET', '/me')).id;
  const plank = await call<{ id: string }>(trainerPage, 'POST', '/exercises', {
    translations: { de: { name: 'Trainer Plank' } },
    exerciseType: 'duration',
  });
  const assigned = await call<{ id: string }>(
    trainerPage,
    'POST',
    `/trainer/clients/${clientId}/routines`,
    {
      name: 'Rumpf',
      exercises: [{ exerciseId: plank.id, sets: [{ targetMetrics: { duration_s: 60 } }] }],
    },
  );

  // Gerät: Sync holt Routine und Übung, danach reicht der lokale Bestand.
  const network = networkOf(page, ApiError);
  const store = new MemoryStore();
  const transport = transportOf(network);
  await syncOnce(store, transport);
  await cacheReferencedExercises(store, network);
  const app = createLocalApi({ store, network, newId: () => randomUUID() });
  const local = <T>(method: string, path: string, body?: unknown) =>
    app(method, path, body) as Promise<T>;

  const picker = await local<Exercises>('GET', '/exercises?q=Trainer%20Plank');
  expect(picker.items).toEqual([]);
  const routine = await local<Detail>('GET', `/routines/${assigned.id}`);
  expect(routine.exercises[0]).toMatchObject({ name: 'Trainer Plank', exerciseType: 'duration' });

  const started = await local<Detail>('POST', '/workouts', { routineId: assigned.id });
  await local('PUT', `/workouts/${started.id}`, {
    name: started.name,
    notes: '',
    startedAt: started.startedAt,
    endedAt: null,
    exercises: [
      {
        exerciseId: plank.id,
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        sets: [{ setType: 'normal', metrics: { duration_s: 75 }, completed: true }],
      },
    ],
  });
  await local('POST', `/workouts/${started.id}/finish`);
  const report = await syncOnce(store, transport);
  expect(report.rejected).toEqual([]);
  const saved = await call<Detail>(page, 'GET', `/workouts/${started.id}`);
  expect(saved.exercises[0]?.sets[0]?.metrics).toEqual({ duration_s: 75 });

  // Altlast mit geratenem Typ: abgelehnt, bleibt aber auf dem Gerät und lässt sich richten.
  const old = await local<Detail>('POST', '/workouts', { routineId: assigned.id });
  const logged = (metrics: object, endedAt: string | null) => ({
    name: 'Altlast',
    notes: '',
    startedAt: old.startedAt,
    endedAt,
    exercises: [
      {
        exerciseId: plank.id,
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        sets: [{ setType: 'normal', metrics, completed: true }],
      },
    ],
  });
  await local('PUT', `/workouts/${old.id}`, logged({ weight_kg: 0, reps: 60 }, null));
  for (let run = 0; run < 2; run += 1) {
    expect((await syncOnce(store, transport)).rejected).toMatchObject([
      { id: old.id, status: 'invalid' },
    ]);
  }
  expect(await local<Detail>('GET', `/workouts/${old.id}`)).toMatchObject({
    exercises: [{ sets: [{ metrics: { weight_kg: 0, reps: 60 } }] }],
  });
  await local('PUT', `/workouts/${old.id}`, logged({ duration_s: 60 }, new Date().toISOString()));
  expect((await syncOnce(store, transport)).rejected).toEqual([]);

  // Unbekannte ID: fehlt in der Antwort, ohne Fehler.
  const unknown = await network<Exercises>('GET', `/exercises?ids=${randomUUID()}&limit=100`);
  expect(unknown.items).toEqual([]);

  // Trainerkonto weg: Ein neues Gerät kennt Name und Typ trotzdem.
  await call(trainerPage, 'POST', '/api/auth/delete-user', { password: trainer.password });
  const fresh = new MemoryStore();
  await syncOnce(fresh, transport);
  await cacheReferencedExercises(fresh, network);
  const freshApp = createLocalApi({ store: fresh, network, newId: () => randomUUID() });
  const orphaned = (await freshApp('GET', `/workouts/${started.id}`)) as Detail;
  expect(orphaned.exercises[0]).toMatchObject({
    name: 'Trainer Plank',
    exerciseType: 'duration',
  });

  // Web-App: Name und Zeit im Verlauf, nicht in der Übungsliste.
  await page.goto(`workout/${started.id}/zusammenfassung`);
  await expect(visible(page.getByText('Trainer Plank'))).toBeVisible();
  await expect(visible(page.getByText(/1:15/))).toBeVisible();
  await page.goto('uebungen');
  await visible(page.getByLabel('Übung suchen')).fill('Trainer Plank');
  await expect(visible(page.getByText(/Keine Übung/))).toBeVisible();
});
