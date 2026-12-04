/**
 * Legt ein bestätigtes lokales Testkonto an (API und Mailpit müssen laufen)
 * und gibt E-Mail und Passwort als Shell-Variablen aus. Nur für lokale Tests
 * auf localhost, z. B. für die Maestro-Abläufe.
 *
 *   eval "$(node scripts/testkonto.mts)"
 */
import { randomBytes } from 'node:crypto';

const API = process.env['E2E_API_URL'] ?? 'http://localhost:3000';
const MAILPIT = process.env['E2E_MAILPIT_URL'] ?? 'http://localhost:8025';
const WEB = 'http://localhost:8081';

const email = `maestro-${randomBytes(4).toString('hex')}@example.org`;
const password = `test-${randomBytes(12).toString('hex')}`;
const signUp = await fetch(`${API}/api/auth/sign-up/email`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: WEB },
  body: JSON.stringify({ name: 'Mia Maestro', email, password, callbackURL: `${WEB}/` }),
});
if (!signUp.ok) throw new Error(`Registrierung fehlgeschlagen: ${String(signUp.status)}`);

let link: string | undefined;
for (let attempt = 0; attempt < 40 && link === undefined; attempt += 1) {
  const search = (await (
    await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
  ).json()) as { messages?: { ID: string }[] };
  const id = search.messages?.[0]?.ID;
  if (id === undefined) {
    await new Promise((done) => setTimeout(done, 250));
    continue;
  }
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  link = /https?:\/\/\S+/.exec(message.Text)?.[0];
}
if (link === undefined) throw new Error('Keine Bestätigungsmail in Mailpit');
await fetch(link, { redirect: 'manual' });
process.stdout.write(`export EMAIL='${email}' PASSWORD='${password}'\n`);
