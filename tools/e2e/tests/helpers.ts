/**
 * Testkonten und API-Aufrufe für die E2E-Tests. Konten bekommen eine
 * zufällige example.org-Adresse, die Bestätigungsmail kommt aus Mailpit.
 */
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { expect, type Locator, type Page, test } from '@playwright/test';

export const API = process.env['E2E_API_URL'] ?? 'http://localhost:3000';
const MAILPIT = process.env['E2E_MAILPIT_URL'] ?? 'http://localhost:8025';
export const APP_ORIGIN = new URL(process.env['E2E_BASE_URL'] ?? 'http://localhost:8081/app/')
  .origin;

export interface Account {
  name: string;
  email: string;
  password: string;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Auf das Ende der Anfragegrenze warten; die Wartezeit zählt nicht gegen den Test. */
async function pauseForLimit(retryAfter: string | null | undefined): Promise<void> {
  const seconds = Number(retryAfter ?? '5');
  const pause = (Number.isFinite(seconds) ? seconds : 5) * 1000 + 250;
  test.setTimeout(test.info().timeout + pause);
  await sleep(pause);
}

/** Registriert ein Konto über die API und bestätigt die E-Mail per Link aus Mailpit. */
export async function confirmedAccount(name: string): Promise<Account> {
  const account = {
    name,
    email: `e2e-${randomBytes(5).toString('hex')}@example.org`,
    password: `e2e-${randomBytes(12).toString('hex')}`,
  };
  const register = () =>
    fetch(`${API}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: APP_ORIGIN },
      body: JSON.stringify({ ...account, callbackURL: `${APP_ORIGIN}/app/` }),
    });
  let response = await register();
  // Die API begrenzt Registrierungen je IP (ci.sh setzt die Grenze hoch). Bei 429 warten.
  for (let attempt = 0; response.status === 429 && attempt < 5; attempt += 1) {
    await pauseForLimit(response.headers.get('x-retry-after'));
    response = await register();
  }
  expect(response.ok, `Registrierung: ${String(response.status)}`).toBe(true);
  const link = await confirmationLink(account.email);
  let confirmed = await fetch(link, { redirect: 'manual' });
  // Auch der Bestätigungslink läuft bei vielen Tests in die Anfragegrenze.
  for (let attempt = 0; confirmed.status === 429 && attempt < 5; attempt += 1) {
    await pauseForLimit(confirmed.headers.get('x-retry-after'));
    confirmed = await fetch(link, { redirect: 'manual' });
  }
  expect(confirmed.status).toBeLessThan(400);
  return account;
}

/** Betreffzeilen aller Mails an eine Adresse, wartet kurz auf mindestens `count` Stück. */
export async function mailSubjects(email: string, count = 1): Promise<string[]> {
  let subjects: string[] = [];
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
    ).json()) as { messages?: { Subject: string }[] };
    subjects = (search.messages ?? []).map((message) => message.Subject);
    if (subjects.length >= count) return subjects;
    await sleep(250);
  }
  return subjects;
}

async function confirmationLink(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
    ).json()) as { messages?: { ID: string }[] };
    const id = search.messages?.[0]?.ID;
    if (id !== undefined) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const link = /https?:\/\/\S+/.exec(message.Text)?.[0];
      if (link !== undefined) return link;
    }
    await sleep(250);
  }
  throw new Error(`Keine Bestätigungsmail für ${email}`);
}

/**
 * Der Stack von Expo Router lässt vorherige Screens im DOM. Gemeint ist immer
 * das sichtbare, zuletzt geöffnete Element.
 */
export const visible = (locator: Locator): Locator => locator.locator('visible=true').last();

export async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto('anmelden');
  await visible(page.getByLabel('E-Mail', { exact: true })).fill(account.email);
  await visible(page.getByLabel('Passwort', { exact: true })).fill(account.password);
  const button = visible(page.getByRole('button', { name: 'Anmelden', exact: true }));
  const alert = visible(page.getByRole('alert'));
  // Better Auth lässt wenige Anmeldungen pro 10 s zu. Mehrere Tests hintereinander warten kurz.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await button.click();
    if (attempt > 0) await alert.waitFor({ state: 'hidden' });
    const outcome = await Promise.race([
      page.waitForURL((url) => !url.pathname.endsWith('/anmelden')).then(() => 'in' as const),
      alert
        .waitFor()
        .then(async () =>
          (await alert.innerText()).startsWith('Zu viele Anfragen') ? 'limited' : 'error',
        ),
    ]);
    // Andere Fehler (z. B. falsches Passwort) prüft der Test selbst.
    if (outcome !== 'limited') return;
    await sleep(10_000);
  }
}

/** API-Aufruf aus dem Browser mit dem Sitzungs-Cookie (HttpOnly, für Tests unsichtbar). */
export async function call<T>(
  page: Page,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const result = await page.evaluate(
    async ({ api, method, path, body }) => {
      const response = await fetch(api + path, {
        method,
        credentials: 'include',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? null : JSON.stringify(body),
      });
      return {
        status: response.status,
        json: response.status === 204 ? null : await response.json(),
      };
    },
    { api: API, method, path, body },
  );
  expect(result.status, `${method} ${path}: ${JSON.stringify(result.json)}`).toBeLessThan(400);
  return result.json as T;
}

/**
 * Sammelt Fehler aus Seite und Konsole, z. B. CSP-Verstöße. 401 auf /me ist
 * beim Start normal, 429 kommt vom Anmelde-Limit, auf das signIn wartet.
 */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error' && !/status of (401|429)\b/.test(text)) errors.push(text);
  });
  return errors;
}

/**
 * Rolle vergeben wie im Betrieb über das Skript der API. Braucht
 * DATABASE_ADMIN_URL und MIGRATOR_PASSWORD aus scripts/ci.sh.
 */
export function grantRole(email: string, role: 'admin' | 'trainer'): void {
  execFileSync('pnpm', ['--silent', '--filter', '@gt/api', 'role', 'grant', email, role], {
    stdio: 'pipe',
  });
}

/** Einmalcode nach RFC 6238 (SHA-1, 6 Stellen, 30 s) wie eine Authenticator-App. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/=+$/, '').toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error(`Kein Base32: ${char}`);
    bits += value.toString(2).padStart(5, '0');
  }
  const key = Buffer.from(
    Array.from({ length: Math.floor(bits.length / 8) }, (_, index) =>
      Number.parseInt(bits.slice(index * 8, index * 8 + 8), 2),
    ),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = (hash.at(-1) ?? 0) & 0x0f;
  const code = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

/** Zwei-Faktor auf der Einrichtungsseite aktivieren (Admin- und Trainer-Bereich). */
export async function enableTwoFactor(page: Page, password: string): Promise<void> {
  await visible(page.getByLabel('Passwort', { exact: true })).fill(password);
  await visible(page.getByRole('button', { name: 'Weiter' })).click();
  const secret = await visible(page.getByText(/^[A-Z2-7]{16,}$/)).innerText();
  await visible(page.getByLabel('Code aus der App', { exact: true })).fill(totp(secret));
  await visible(page.getByRole('button', { name: 'Aktivieren' })).click();
}

/** Rückfrage bestätigen: erst nach der Mindestwartezeit, wie ein Mensch, der sie liest. */
export async function confirmClick(button: Locator): Promise<void> {
  await button.page().waitForTimeout(600);
  await button.click();
}

/**
 * Absenden wie ein Mensch: Meldet die API „Zu viele Anfragen“, warten und noch einmal.
 * Better Auth begrenzt seine Routen je IP.
 */
export async function submitPastLimit(
  page: Page,
  path: string,
  submit: () => Promise<void>,
): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (answer) => answer.url().endsWith(path) && answer.request().method() === 'POST',
      ),
      submit(),
    ]);
    if (response.status() !== 429) return;
    await pauseForLimit(response.headers()['x-retry-after']);
  }
}
