import { describe, expect, it } from 'vitest';
import { type Backup, createSaveQueue } from './save-queue.ts';

/** Senden, das erst auf Zuruf antwortet. */
function setup() {
  const sent: string[] = [];
  const answers: { ok: () => void; fail: () => void }[] = [];
  let stored: string | null = null;
  const backup: Backup<string> = {
    read: () => stored,
    write: (value) => {
      stored = value;
    },
    remove: () => {
      stored = null;
    },
  };
  const queue = createSaveQueue<string>(
    (value) =>
      new Promise((resolve, reject) => {
        sent.push(value);
        answers.push({
          ok: resolve,
          fail: () => {
            reject(new Error('offline'));
          },
        });
      }),
    backup,
  );
  const answer = async (how: 'ok' | 'fail' = 'ok') => {
    answers.shift()?.[how]();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { queue, sent, answer, stored: () => stored };
}

describe('Reihung beim Speichern', () => {
  it('hat nie zwei Anfragen zugleich unterwegs und überspringt veraltete Stände', async () => {
    const { queue, sent, answer, stored } = setup();
    queue.set('a');
    const first = queue.flush();
    queue.set('b');
    const second = queue.flush();
    queue.set('c');
    expect(sent).toEqual(['a']);
    await answer();
    expect(sent).toEqual(['a', 'c']);
    expect(stored()).toBe('c');
    await answer();
    await Promise.all([first, second]);
    expect(queue.pending).toBe(false);
    expect(stored()).toBeNull();
  });

  it('behält nach einem Fehler den neuesten Stand und sendet ihn beim nächsten Mal', async () => {
    const { queue, sent, answer, stored } = setup();
    queue.set('a');
    const failed = expect(queue.flush()).rejects.toThrow('offline');
    queue.set('b');
    await answer('fail');
    await failed;
    expect(queue.unsent()).toBe('b');
    expect(stored()).toBe('b');
    const again = queue.flush();
    await answer();
    await again;
    expect(sent).toEqual(['a', 'b']);
    expect(queue.unsent()).toBeNull();
  });

  it('wartet beim Schließen die laufende Anfrage ab und sendet nichts Weiteres', async () => {
    const { queue, sent, answer } = setup();
    queue.set('a');
    void queue.flush();
    queue.set('b');
    let closed = false;
    const closing = queue.close().then(() => {
      closed = true;
    });
    expect(closed).toBe(false);
    await answer();
    await closing;
    await queue.flush();
    expect(sent).toEqual(['a']);
    queue.reopen();
    const rest = queue.flush();
    await answer();
    await rest;
    expect(sent).toEqual(['a', 'b']);
  });

  it('wartet mit settle das laufende Senden ab, auch wenn es scheitert', async () => {
    const { queue, sent, answer } = setup();
    queue.set('a');
    const failed = expect(queue.flush()).rejects.toThrow('offline');
    let settled = false;
    const settling = queue.settle().then(() => {
      settled = true;
    });
    expect(settled).toBe(false);
    await answer('fail');
    await settling;
    await failed;
    expect(sent).toEqual(['a']);
  });

  it('bleibt nach drop nutzbar', async () => {
    const { queue, sent, answer, stored } = setup();
    queue.set('a');
    queue.drop();
    expect(stored()).toBeNull();
    queue.set('b');
    const next = queue.flush();
    await answer();
    await next;
    expect(sent).toEqual(['b']);
  });

  it('nimmt nach forget nichts mehr mit', async () => {
    const { queue, sent, stored } = setup();
    queue.set('a');
    queue.forget();
    await queue.flush();
    expect(sent).toEqual([]);
    expect(stored()).toBeNull();
    expect(queue.unsent()).toBeNull();
  });
});
