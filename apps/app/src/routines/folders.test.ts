import type { Folder, RoutineSummary } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { groupRoutines } from './folders.ts';

const routine = (id: string, folderId: string | null): RoutineSummary => ({
  id,
  name: id,
  folderId,
  exerciseNames: [],
  exerciseCount: 0,
  assignedByTrainer: false,
  updatedAt: '2026-12-04T10:00:00.000Z',
});
const folder = (id: string, name: string, position: number): Folder => ({ id, name, position });

describe('groupRoutines', () => {
  it('Ordner nach Position, ohne Ordner am Ende, Unbekanntes zählt als ohne Ordner', () => {
    const groups = groupRoutines(
      [routine('a', 'f2'), routine('b', null), routine('c', 'f1'), routine('d', 'weg')],
      [folder('f1', 'Beine', 2), folder('f2', 'Arme', 1)],
    );
    expect(
      groups.map((group) => [group.folder?.name ?? null, group.routines.map((r) => r.id)]),
    ).toEqual([
      ['Arme', ['a']],
      ['Beine', ['c']],
      [null, ['b', 'd']],
    ]);
  });

  it('ohne Ordner und ohne Routinen eine leere Gruppe', () => {
    expect(groupRoutines([], [])).toEqual([{ folder: null, routines: [] }]);
  });

  it('leere Ordner bleiben sichtbar, ohne leere Gruppe „ohne Ordner“', () => {
    expect(groupRoutines([], [folder('f1', 'Beine', 0)])).toEqual([
      { folder: folder('f1', 'Beine', 0), routines: [] },
    ]);
  });
});
