import { createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createSmtpMailer, MailError, SMTP_TIMEOUTS } from '../src/mail.ts';
import { startSmtp } from './smtp.ts';

const MAIL = { to: 'b@example.org', subject: 's', text: 't' };
/**
 * Stille doppelt so lang wie Verbindung und Begrüßung, wie in SMTP_TIMEOUTS. Bei
 * gleichen Werten laufen beide Uhren zugleich ab, und der Zufall entscheidet, ob
 * ein stummer Server als Begrüßungs- oder als unklares Stille-Limit gilt.
 */
const SHORT = { connectionTimeout: 300, greetingTimeout: 300, socketTimeout: 600 };

const notSent = async (url: string, deadlineMs?: number) => {
  const mailer = createSmtpMailer(url, 'a@example.org', {
    timeouts: deadlineMs === undefined ? SHORT : {},
    ...(deadlineMs === undefined ? {} : { deadlineMs }),
  });
  const error = await mailer.send(MAIL).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(MailError);
  return (error as MailError).notSent;
};

/** Nimmt die Mail ganz an und bricht dann ab oder schweigt. */
async function afterData(mode: 'cut' | 'mute') {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => undefined);
    socket.write('220 attrappe\r\n');
    let data = false;
    socket.on('data', (chunk) => {
      const line = String(chunk);
      if (data) {
        if (mode === 'cut' && line.includes('\r\n.\r\n')) socket.destroy();
      } else if (/^DATA/i.test(line)) {
        data = true;
        socket.write('354 weiter\r\n');
      } else socket.write('250 ok\r\n');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `smtp://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}

describe('Sicher nicht zugestellt', () => {
  it('setzt voraus, dass Verbindung und Begrüßung vor der Stille ablaufen', () => {
    const { connectionTimeout, greetingTimeout, socketTimeout } = SMTP_TIMEOUTS;
    expect(socketTimeout).toBeGreaterThan(connectionTimeout);
    expect(socketTimeout).toBeGreaterThan(greetingTimeout);
  });

  it('gilt ohne Verbindung', async () => {
    expect(await notSent('smtp://127.0.0.1:1')).toBe(true);
  });

  it.each(['silent', 'reject'] as const)('gilt beim Server "%s"', async (behaviour) => {
    const smtp = await startSmtp(behaviour);
    expect(await notSent(smtp.url)).toBe(true);
    await smtp.close();
  });

  it.each(['cut', 'mute'] as const)('gilt nicht nach der Übergabe (%s)', async (mode) => {
    const smtp = await afterData(mode);
    expect(await notSent(smtp.url)).toBe(false);
    smtp.close();
  });

  it('gilt nicht, wenn die Frist für den ganzen Versand abläuft', async () => {
    const smtp = await afterData('mute');
    expect(await notSent(smtp.url, 300)).toBe(false);
    smtp.close();
  });
});
