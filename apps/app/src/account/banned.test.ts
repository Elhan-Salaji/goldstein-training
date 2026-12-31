import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/errors.ts';

const steps = vi.hoisted(() => ({ done: [] as string[], offlineFails: false }));
const request = vi.hoisted(() => vi.fn());

vi.mock('../lib/api.ts', () => ({ network: request }));
vi.mock('../workout/saving.ts', () => ({ clearDrafts: () => steps.done.push('drafts') }));
vi.mock('../offline/runtime', () => ({
  deleteOffline: (email: string) => {
    if (steps.offlineFails) return Promise.reject(new Error('Datenbank zu'));
    steps.done.push(`offline ${email}`);
    return Promise.resolve();
  },
}));
vi.mock('../lib/token.ts', () => ({
  clearSessionToken: () => Promise.resolve(steps.done.push('token')),
  clearLastUser: () => Promise.resolve(steps.done.push('nutzer')),
}));

const { deleteBannedAccount } = await import('./banned.ts');

describe('Gesperrtes Konto löschen', () => {
  beforeEach(() => {
    request.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    Object.assign(steps, { done: [], offlineFails: false });
    request.mockReset();
  });

  it('schickt Adresse und Passwort und räumt danach das Gerät', async () => {
    await expect(deleteBannedAccount('anna@example.org', 'geheim')).resolves.toBe(true);
    expect(request).toHaveBeenCalledExactlyOnceWith('POST', '/api/auth/delete-banned-user', {
      email: 'anna@example.org',
      password: 'geheim',
    });
    expect(steps.done).toEqual(['drafts', 'offline anna@example.org', 'token', 'nutzer']);
  });

  it('löscht lokal nichts, wenn die API ablehnt', async () => {
    request.mockRejectedValue(new ApiError(401, 'E-Mail oder Passwort stimmt nicht.'));
    await expect(deleteBannedAccount('anna@example.org', 'falsch')).rejects.toThrow(
      'E-Mail oder Passwort stimmt nicht.',
    );
    expect(steps.done).toEqual([]);
  });

  it('meldet das gelöschte Konto auch, wenn lokal etwas liegen bleibt', async () => {
    steps.offlineFails = true;
    await expect(deleteBannedAccount('anna@example.org', 'geheim')).resolves.toBe(false);
    expect(steps.done).toEqual(['drafts', 'token', 'nutzer']);
  });
});
