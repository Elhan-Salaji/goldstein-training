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

  const quiet = () => {
    const lines: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    return lines;
  };
  const hang = () => new Promise<void>(() => undefined);

  it('nimmt Vorrang-Sendungen bei voller Warteschlange an und startet sie sofort', async () => {
    quiet();
    const outbox = createOutbox({ concurrency: 2, capacity: 3 });
    for (let i = 0; i < 5; i += 1) await outbox.run(hang);
    expect(await outbox.run(hang)).toBe(false);
    let sent = false;
    const accepted = await outbox.run(
      () => {
        sent = true;
        return Promise.resolve();
      },
      { priority: true },
    );
    expect([accepted, sent]).toEqual([true, true]);
  });

  it('sendet wartende Vorrang-Sendungen vor allen anderen', async () => {
    quiet();
    const outbox = createOutbox({ concurrency: 1, reserved: 1, capacity: 5 });
    const gates: (() => void)[] = [];
    const order: string[] = [];
    const job = (name: string) => () => {
      order.push(name);
      return new Promise<void>((resolve) => gates.push(resolve));
    };
    await outbox.run(job('normal 1'));
    await outbox.run(job('normal 2'));
    await outbox.run(job('vorrang 1'), { priority: true });
    await outbox.run(job('vorrang 2'), { priority: true });
    expect(order).toEqual(['normal 1', 'vorrang 1']);
    for (let i = 0; i < 4; i += 1) {
      gates[i]?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
    await outbox.idle(1000);
    expect(order).toEqual(['normal 1', 'vorrang 1', 'vorrang 2', 'normal 2']);
  });

  it('lässt normale Sendungen nie den reservierten Platz belegen', async () => {
    quiet();
    const outbox = createOutbox({ concurrency: 2, reserved: 1, capacity: 10 });
    const gate = Promise.withResolvers<undefined>();
    let started = 0;
    const job = async () => {
      started += 1;
      await gate.promise;
    };
    for (let i = 0; i < 6; i += 1) await outbox.run(job);
    expect(started).toBe(2);
    await outbox.run(job, { priority: true });
    expect(started).toBe(3);
    gate.resolve(undefined);
    await outbox.idle(1000);
    expect(started).toBe(7);
  });

  it('zählt Verworfenes je Warteschlange, ohne Adressen', async () => {
    const lines = quiet();
    const outbox = createOutbox({
      concurrency: 1,
      reserved: 1,
      capacity: 0,
      priorityCapacity: 1,
    });
    for (let i = 0; i < 3; i += 1) await outbox.run(hang);
    const priority = [];
    for (let i = 0; i < 3; i += 1) priority.push(await outbox.run(hang, { priority: true }));
    expect(priority).toEqual([true, true, false]);
    const dropped = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(
      dropped.map(({ msg, warteschlange, verworfen }) => [msg, warteschlange, verworfen]),
    ).toEqual([
      ['Mail verworfen, Warteschlange voll', 'sonstige', 1],
      ['Mail verworfen, Warteschlange voll', 'sonstige', 2],
      ['Mail verworfen, Warteschlange voll', 'vorrang', 1],
    ]);
  });

  it('nennt bei gescheiterten Mails die Warteschlange, ohne Adressen', async () => {
    const lines = quiet();
    const outbox = createOutbox({ concurrency: 1, reserved: 0 });
    const fail = () => Promise.reject(new Error('abgelehnt: person@example.org'));
    // Die zweite wartet erst und behält ihre Warteschlange.
    await outbox.run(fail);
    await outbox.run(fail, { priority: true });
    await outbox.idle(1000);
    const failed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(failed.map(({ msg, warteschlange }) => [msg, warteschlange])).toEqual([
      ['Mail nicht versendet', 'sonstige'],
      ['Mail nicht versendet', 'vorrang'],
    ]);
    expect(lines.join('')).not.toContain('example.org');
  });
});
