import { describe, expect, it, vi } from 'vitest';
import { watchVisibility } from './visibility-watch.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('watchVisibility', () => {
  it('fragt nach dem Abgleich erneut und hört nach der ersten Antwort auf', async () => {
    const load = vi
      .fn<() => Promise<'private'>>()
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValue('private');
    let synced: (report: unknown) => void = () => undefined;
    const apply = vi.fn();
    const stop = watchVisibility(
      load,
      (listener) => {
        synced = listener;
        return () => undefined;
      },
      apply,
    );
    await settle();
    expect(apply).toHaveBeenLastCalledWith(null);
    synced(null);
    expect(load).toHaveBeenCalledTimes(1);
    synced({});
    await settle();
    expect(apply).toHaveBeenLastCalledWith('private');
    synced({});
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });
});
