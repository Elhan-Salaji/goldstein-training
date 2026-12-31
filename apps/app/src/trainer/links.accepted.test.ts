import type { TrainerLink } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { acceptedTrainerName } from './links.ts';

const link = (status: string) =>
  [{ role: 'client', status, partner: { name: 'Jonas Weber' } }] as unknown as TrainerLink[];

describe('acceptedTrainerName', () => {
  it('nennt den Trainer nur bei angenommener Freigabe', () => {
    expect(acceptedTrainerName(link('active'))).toBe('Jonas Weber');
    expect(acceptedTrainerName(link('requested'))).toBeNull();
    expect(acceptedTrainerName([])).toBeNull();
  });
});
