import type { WorkoutDetail, WorkoutInput } from '@gt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from './draft.ts';

// Eine Klasse für Test und Modul, auch nach `vi.resetModules`: sonst schlägt `instanceof` fehl.
const { ApiError } = await vi.hoisted(() => import('../lib/errors.ts'));
const api = vi.fn<(method: string, path: string, body?: unknown) => Promise<unknown>>();
vi.mock('../lib/api.ts', async () => ({
  api,
  ApiError,
}));
vi.mock('../lib/master-data.ts', () => ({
  metricsByType: () =>
    Promise.resolve({
      weight_reps: [
        {
          key: 'weight_kg',
          unitDimension: 'mass',
          valueType: 'decimal',
          required: true,
          min: 0,
          max: 1000,
        },
      ],
    }),
}));

/** Wie localStorage: Object.keys liefert die gespeicherten Schlüssel. */
function memoryStorage() {
  const storage = {} as Record<string, string> & Storage;
  Object.defineProperties(storage, {
    getItem: { value: (key: string) => storage[key] ?? null },
    setItem: {
      value: (key: string, value: string) => {
        storage[key] = value;
      },
    },
    removeItem: {
      value: (key: string) => {
        Reflect.deleteProperty(storage, key);
      },
    },
  });
  return storage;
}

/** Ein Server mit genau einem Workout. */
function server() {
  let saves = 0;
  const state = { weight: 60, endedAt: null as string | null };
  const detail = (): WorkoutDetail =>
    ({
      id: 'w1',
      name: 'Training',
      notes: '',
      routineId: null,
      startedAt: '2026-01-01T10:00:00.000Z',
      endedAt: state.endedAt,
      records: [],
      exercises: [
        {
          id: `e${String(saves)}`,
          exerciseId: 'x',
          name: 'Rudern',
          exerciseType: 'weight_reps',
          thumbnail: null,
          supersetGroup: null,
          restSeconds: null,
          notes: '',
          previousSets: [],
          sets: [
            {
              id: `s${String(saves)}`,
              setType: 'normal',
              metrics: { weight_kg: state.weight },
              completed: false,
            },
          ],
        },
      ],
    }) as unknown as WorkoutDetail;
  const save = (weight: number) => {
    saves += 1;
    state.weight = weight;
  };
  return { state, detail, save };
}

const draft = (weight: number): Draft => ({
  name: 'Training',
  notes: '',
  startedAt: '2026-01-01T10:00:00.000Z',
  exercises: [
    {
      key: 'k1',
      exerciseId: 'x',
      name: 'Rudern',
      exerciseType: 'weight_reps',
      thumbnail: null,
      supersetGroup: null,
      restSeconds: null,
      notes: '',
      previousSets: [{ setType: 'normal', metrics: { weight_kg: 55 } }],
      sets: [
        { key: 'k2', setType: 'normal', values: { weight_kg: String(weight) }, completed: false },
      ],
    },
  ],
});

let storage: ReturnType<typeof memoryStorage>;
let remote: ReturnType<typeof server>;
let online = true;

/** Frisches Modul, wie nach einem Neuladen der Seite. */
async function load(user: string | null = 'anna') {
  vi.resetModules();
  const saving = await import('./saving.ts');
  if (user !== null) saving.claimDrafts(user);
  return saving;
}

const drafts = () => Object.keys(storage).filter((key) => key.startsWith('gt.workout-entwurf.'));
const puts = () => api.mock.calls.filter(([method]) => method === 'PUT').length;
const sentWeight = () =>
  (api.mock.calls.findLast(([method]) => method === 'PUT')?.[2] as WorkoutInput | undefined)
    ?.exercises[0]?.sets[0]?.metrics['weight_kg'];

/** Offline einen Stand eintragen: Er liegt danach nur im Entwurf. */
async function typeOffline(weight: number) {
  const saving = await load();
  const saver = saving.saverFor('w1');
  saver.accept(remote.detail());
  online = false;
  saver.set(draft(weight));
  await expect(saver.flush()).rejects.toThrow('offline');
  online = true;
  api.mockClear();
  return { saving, saver };
}

beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
  remote = server();
  online = true;
  api.mockReset();
  api.mockImplementation((method, _path, body) => {
    if (!online) return Promise.reject(new ApiError(0, 'offline'));
    if (method === 'PUT') {
      const weight = (body as WorkoutInput).exercises[0]?.sets[0]?.metrics['weight_kg'];
      remote.save(weight ?? 0);
    }
    return Promise.resolve(remote.detail());
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Entwurf im Speicher', () => {
  it('entsteht nicht mehr, nachdem ein anderer Tab abgemeldet hat', async () => {
    const first = await load();
    const saver = first.saverFor('w1');
    saver.accept(remote.detail());
    // Zweiter Tab: eigenes Modul, derselbe Speicher.
    const second = await load();
    second.clearDrafts();
    saver.set(draft(99));
    expect(drafts()).toEqual([]);
  });

  it('entsteht nicht mehr, nachdem ein anderer Tab das Konto gewechselt hat', async () => {
    const first = await load();
    const saver = first.saverFor('w1');
    await load('bea');
    saver.set(draft(99));
    expect(drafts()).toEqual([]);
  });

  it.each([
    ['exerciseType', 'constructor'],
    ['savedAt', 'Zukunft'],
  ])('verwirft einen manipulierten Entwurf (%s)', async (field) => {
    await typeOffline(99);
    const key = 'gt.workout-entwurf.anna.w1';
    const entry = JSON.parse(storage[key] ?? '') as {
      savedAt: number;
      draft: { exercises: { exerciseType: string }[] };
    };
    if (field === 'savedAt') entry.savedAt = Date.now() + 60 * 60 * 1000;
    else for (const exercise of entry.draft.exercises) exercise.exerciseType = 'constructor';
    storage.setItem(key, JSON.stringify(entry));
    const saving = await load();
    expect(saving.saverFor('w1').unsent()).toBeNull();
  });

  it('gehört zum Konto und enthält keine Werte vom letzten Mal', async () => {
    await typeOffline(99);
    expect(drafts()).toEqual(['gt.workout-entwurf.anna.w1']);
    expect(JSON.stringify(storage)).not.toContain('previousSets');
  });

  it('wird bei der Anmeldung eines anderen Kontos gelöscht, ohne etwas zu senden', async () => {
    const { saving } = await typeOffline(99);
    saving.claimDrafts('bea');
    expect(drafts()).toEqual([]);
    expect(await saving.sendDrafts()).toBe('sent');
    expect(puts()).toBe(0);
  });

  it('bleibt bei der erneuten Anmeldung desselben Kontos', async () => {
    await typeOffline(99);
    const saving = await load('anna');
    expect(saving.saverFor('w1').unsent()?.exercises[0]?.sets[0]?.values).toEqual({
      weight_kg: '99',
    });
  });

  it('lebt höchstens 7 Tage ab der ersten ungespeicherten Änderung', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { saver } = await typeOffline(99);
    vi.setSystemTime(Date.now() + 6 * 24 * 60 * 60 * 1000);
    // Spätere Änderungen verlängern nichts.
    saver.set(draft(100));
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    const saving = await load(null);
    saving.dropExpiredDrafts();
    expect(drafts()).toEqual([]);
  });

  it.each([
    '{}',
    'null',
    'kein JSON',
    '{"savedAt":NOW,"base":null,"sent":null,"draft":{}}',
    '{"savedAt":NOW,"base":null,"sent":null,"draft":{"name":"a","notes":"","startedAt":"b","exercises":[{}]}}',
  ])('verwirft einen kaputten Entwurf: %s', async (text) => {
    const saving = await load();
    storage.setItem('gt.workout-entwurf.anna.w1', text.replace('NOW', String(Date.now())));
    expect(saving.saverFor('w1').unsent()).toBeNull();
    expect(drafts()).toEqual([]);
  });
});

describe('Nach einem gescheiterten Senden', () => {
  it('sieht vor dem nächsten PUT nach', async () => {
    const { saver } = await typeOffline(99);
    await saver.flush();
    expect(api.mock.calls.map(([method]) => method)).toEqual(['GET', 'PUT']);
  });

  it('sendet auch dann, wenn der Server den Inhalt schon hat', async () => {
    const { saver } = await typeOffline(60);
    await saver.flush();
    expect(puts()).toBe(1);
  });

  it('sendet nichts an ein beendetes Workout', async () => {
    const { saving, saver } = await typeOffline(99);
    remote.state.endedAt = '2026-01-01T11:00:00.000Z';
    await expect(saver.flush()).rejects.toBeInstanceOf(saving.AlreadyFinished);
    expect(puts()).toBe(0);
  });

  it('überschreibt keinen anderswo gespeicherten Stand', async () => {
    const { saving, saver } = await typeOffline(99);
    remote.save(150);
    await expect(saver.flush()).rejects.toBeInstanceOf(saving.ChangedElsewhere);
    expect(puts()).toBe(0);
  });

  it('erkennt den eigenen Stand wieder, wenn nur die Antwort fehlte', async () => {
    const saving = await load();
    const saver = saving.saverFor('w1');
    saver.accept(remote.detail());
    api.mockImplementationOnce(() => {
      remote.save(99);
      return Promise.reject(new ApiError(0, 'Antwort verloren'));
    });
    saver.set(draft(99));
    await expect(saver.flush()).rejects.toThrow('Antwort verloren');
    saver.set(draft(100));
    await saver.flush();
    expect(remote.state.weight).toBe(100);
  });

  it('sendet nach 409 nicht erneut', async () => {
    const saving = await load();
    const saver = saving.saverFor('w1');
    saver.accept(remote.detail());
    api.mockImplementation((method) => {
      if (method === 'PUT') return Promise.reject(new ApiError(409, 'beendet'));
      return Promise.resolve({ ...remote.detail(), endedAt: '2026-01-01T11:00:00.000Z' });
    });
    saver.set(draft(99));
    await expect(saver.flush()).rejects.toMatchObject({ lost: true });
    await expect(saver.flush()).rejects.toBeInstanceOf(saving.AlreadyFinished);
    expect(puts()).toBe(1);
  });
});

describe('Vor dem Abmelden', () => {
  it('sendet auch einen Entwurf von vor dem Neuladen', async () => {
    await typeOffline(99);
    const saving = await load();
    expect(await saving.sendDrafts()).toBe('sent');
    expect(sentWeight()).toBe(99);
    expect(drafts()).toEqual([]);
  });

  it('meldet, was sich nicht speichern lässt, und behält es', async () => {
    await typeOffline(99);
    const saving = await load();
    online = false;
    expect(await saving.sendDrafts()).toBe('unsent');
    expect(drafts()).toHaveLength(1);
    saving.clearDrafts();
    expect(drafts()).toEqual([]);
  });

  it('behält den Entwurf, wenn die Sitzung abgelaufen ist', async () => {
    await typeOffline(99);
    const saving = await load();
    api.mockRejectedValue(new ApiError(401, 'Nicht angemeldet'));
    expect(await saving.sendDrafts()).toBe('signed-out');
    expect(drafts()).toHaveLength(1);
  });

  it('fragt, bevor verloren geht, was zu einem beendeten Workout gehört', async () => {
    await typeOffline(99);
    const saving = await load();
    remote.state.endedAt = '2026-01-01T11:00:00.000Z';
    expect(await saving.sendDrafts()).toBe('unsent');
    expect(puts()).toBe(0);
    expect(drafts()).toHaveLength(1);
  });

  it('fragt nicht, wenn der beendete Stand beim Server schon stimmt', async () => {
    await typeOffline(60);
    const saving = await load();
    remote.state.endedAt = '2026-01-01T11:00:00.000Z';
    expect(await saving.sendDrafts()).toBe('sent');
    expect(drafts()).toEqual([]);
  });

  it.each([
    ['anderswo geändert', () => remote.save(150)],
    ['verworfen', () => api.mockRejectedValue(new ApiError(404, 'Nicht gefunden'))],
  ])('fragt, wenn das Workout %s ist', async (_name, elsewhere) => {
    await typeOffline(99);
    const saving = await load();
    elsewhere();
    expect(await saving.sendDrafts()).toBe('unsent');
    expect(drafts()).toHaveLength(1);
  });
});
