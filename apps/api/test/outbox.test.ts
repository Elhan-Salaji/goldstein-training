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
});
