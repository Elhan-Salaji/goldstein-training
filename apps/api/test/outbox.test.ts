import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOutbox } from '../src/outbox.ts';

describe('Versand neben der Anfrage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('wartet nicht auf die Sendung, beim Herunterfahren aber schon', async () => {
    const outbox = createOutbox();
    const gate = Promise.withResolvers<undefined>();
    let done = false;
    await outbox.run(async () => {
      await gate.promise;
      done = true;
    });
    expect(done).toBe(false);
    setTimeout(() => {
      gate.resolve(undefined);
    }, 50);
    await outbox.idle(5000);
    expect(done).toBe(true);
  });

  it('wartet höchstens so lange wie angegeben', async () => {
    const outbox = createOutbox();
    await outbox.run(() => new Promise(() => undefined));
    const before = Date.now();
    await outbox.idle(100);
    expect(Date.now() - before).toBeLessThan(2000);
  });

  it('loggt Fehler ohne Meldung', async () => {
    let output = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });
    const outbox = createOutbox();
    await outbox.run(() =>
      Promise.reject(Object.assign(new Error('Anna anna@example.org'), { responseCode: 554 })),
    );
    await outbox.idle(1000);
    expect(output).toContain('"responseCode":554');
    expect(output).not.toMatch(/anna/i);
  });

  it('sendet wenige Mails gleichzeitig und verwirft, was nicht mehr in die Schlange passt', async () => {
    let output = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });
    const outbox = createOutbox({ concurrency: 2, capacity: 3 });
    const gate = Promise.withResolvers<undefined>();
    let active = 0;
    let most = 0;
    let done = 0;
    for (let i = 0; i < 9; i += 1) {
      const accepted = await outbox.run(async () => {
        most = Math.max(most, ++active);
        await gate.promise;
        active -= 1;
        done += 1;
      });
      expect(accepted).toBe(i < 5);
    }
    expect(active).toBe(2);
    gate.resolve(undefined);
    await outbox.idle(5000);
    expect([most, done]).toEqual([2, 5]);
    expect(output.match(/Warteschlange voll/g)).toHaveLength(4);
  });

  it('hat ohne Angabe Grenzen', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const outbox = createOutbox();
    let started = 0;
    for (let i = 0; i < 1000; i += 1) {
      await outbox.run(() => {
        started += 1;
        return new Promise(() => undefined);
      });
    }
    expect(started).toBe(4);
  });
});
