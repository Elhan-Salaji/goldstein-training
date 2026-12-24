/** Attrappe eines Mailservers: schweigt, lehnt ab oder nimmt an. */
import { once } from 'node:events';
import { type AddressInfo, createServer, type Socket } from 'node:net';

export type SmtpBehaviour =
  /** Nimmt die Verbindung an und sagt nie etwas. */
  | 'silent'
  /** Grüßt und antwortet dann nicht mehr. */
  | 'stall'
  /** Lehnt die Mail ab und wiederholt dabei ihren Inhalt. */
  | 'reject'
  | 'accept';

export async function startSmtp(behaviour: SmtpBehaviour) {
  const sockets = new Set<Socket>();
  /** Alles, was der Client je Mail gesendet hat: Umschlag und Nachricht. */
  const received = { envelope: [] as string[], message: '' };

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    if (behaviour === 'silent') return;
    socket.write('220 attrappe\r\n');
    if (behaviour === 'stall') return;

    let buffer = '';
    let inData = false;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end === -1) return;
        received.message = buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        socket.write(
          behaviour === 'reject'
            ? `554 abgelehnt: ${received.message.replace(/\r\n/g, ' ')}\r\n`
            : '250 ok\r\n',
        );
        return;
      }
      let line = buffer.indexOf('\r\n');
      while (line !== -1) {
        const command = buffer.slice(0, line);
        buffer = buffer.slice(line + 2);
        if (/^(MAIL|RCPT)/i.test(command)) received.envelope.push(command);
        if (/^DATA/i.test(command)) {
          inData = true;
          socket.write('354 weiter\r\n');
        } else {
          socket.write('250 ok\r\n');
        }
        line = buffer.indexOf('\r\n');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`,
    received,
    async close() {
      for (const socket of sockets) socket.destroy();
      server.close();
      await once(server, 'close');
    },
  };
}
