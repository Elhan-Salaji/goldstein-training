/** Registriert, bestätigt und meldet an. Gibt Cookie und Nutzer-ID zurück. */
import type { FastifyInstance } from 'fastify';
import type { MemoryMailer } from '../../src/mail.ts';

export const TEST_PASSWORD = 'lange-sichere-passphrase-42';
export const ORIGIN = { origin: 'https://goldsteinpt.de' };

export async function signUpAndIn(
  app: FastifyInstance,
  mailer: MemoryMailer,
  email: string,
): Promise<{ cookie: string; id: string }> {
  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, payload, headers: ORIGIN });
  await post('/api/auth/sign-up/email', { name: 'Test', email, password: TEST_PASSWORD });
  const link = /https?:\/\/\S+/.exec(mailer.lastTo(email)?.text ?? '')?.[0];
  if (link === undefined) throw new Error('Keine Bestätigungsmail');
  const url = new URL(link);
  await app.inject({ method: 'GET', url: url.pathname + url.search });
  const response = await post('/api/auth/sign-in/email', { email, password: TEST_PASSWORD });
  const cookie =
    [response.headers['set-cookie'] ?? []]
      .flat()
      .find((value) => value.startsWith('gt.session_token='))
      ?.split(';')[0] ?? '';
  const me = await app.inject({ method: 'GET', url: '/me', headers: { cookie } });
  return { cookie, id: (me.json() as { id: string }).id };
}
