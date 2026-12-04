import type { TrainerLink } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { activeClient, currentTrainer, trainerView } from './links.ts';

const link = (
  id: string,
  status: TrainerLink['status'],
  name: string | null,
  role: TrainerLink['role'] = 'trainer',
  requestedAt = '2026-12-01T10:00:00.000Z',
): TrainerLink => ({
  id,
  status,
  role,
  partner: name === null ? null : { id: `p-${id}`, name, email: `${id}@example.org` },
  requestedAt,
  decidedAt: null,
  endedAt: null,
});

describe('trainerView', () => {
  it('trennt Anfragen und Kunden, ohne eigene Kundenrolle und ohne Beendete', () => {
    const view = trainerView([
      link('a', 'active', 'Zoe'),
      link('b', 'active', 'Ali'),
      link('c', 'requested', 'Neu', 'trainer', '2026-12-03T10:00:00.000Z'),
      link('d', 'requested', 'Alt', 'trainer', '2026-12-02T10:00:00.000Z'),
      link('e', 'ended', null),
      link('f', 'declined', null),
      link('g', 'active', 'Mein Trainer', 'client'),
    ]);
    expect(view.clients.map((entry) => entry.partner.name)).toEqual(['Ali', 'Zoe']);
    expect(view.requests.map((entry) => entry.partner.name)).toEqual(['Alt', 'Neu']);
  });
});

describe('activeClient', () => {
  it('findet nur aktive Kunden', () => {
    const links = [link('a', 'active', 'Ali'), link('b', 'requested', 'Bea')];
    expect(activeClient(links, 'p-a')?.id).toBe('a');
    expect(activeClient(links, 'p-b')).toBeUndefined();
  });
});

describe('currentTrainer', () => {
  it('nimmt die laufende Verbindung als Kunde, nicht die als Trainer', () => {
    expect(
      currentTrainer([
        link('a', 'active', 'Mein Kunde'),
        link('b', 'ended', null, 'client'),
        link('c', 'requested', 'Tara', 'client'),
      ])?.id,
    ).toBe('c');
  });

  it('ohne laufende Verbindung nichts', () => {
    expect(currentTrainer([link('a', 'declined', null, 'client')])).toBeUndefined();
  });
});
