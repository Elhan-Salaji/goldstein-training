/**
 * Testkonten und API-Aufrufe für die E2E-Tests. Konten bekommen eine
 * zufällige example.org-Adresse, die Bestätigungsmail kommt aus Mailpit.
 */
import { randomBytes } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';

export const API = process.env['E2E_API_URL'] ?? 'http://localhost:3000';
const MAILPIT = process.env['E2E_MAILPIT_URL'] ?? 'http://localhost:8025';
const APP_ORIGIN = new URL(process.env['E2E_BASE_URL'] ?? 'http://localhost:8081/app/').origin;

export interface Account {
  name: string;
  email: string;
  password: string;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Registriert ein Konto über die API und bestätigt die E-Mail per Link aus Mailpit. */
export async function confirmedAccount(name: string): Promise<Account> {
  const account = {
    name,
    email: `e2e-${randomBytes(5).toString('hex')}@example.org`,
    password: `e2e-${randomBytes(12).toString('hex')}`,
  };
  const response = await fetch(`${API}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: APP_ORIGIN },
    body: JSON.stringify({ ...account, callbackURL: `${APP_ORIGIN}/app/` }),
  });
  expect(response.ok, `Registrierung: ${String(response.status)}`).toBe(true);
  const link = await confirmationLink(account.email);
  const confirmed = await fetch(link, { redirect: 'manual' });
  expect(confirmed.status).toBeLessThan(400);
  return account;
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
  await visible(page.getByRole('button', { name: 'Anmelden', exact: true })).click();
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
  expect(result.status, `${method} ${path}`).toBeLessThan(400);
  return result.json as T;
}

/** Sammelt Fehler aus Seite und Konsole, z. B. CSP-Verstöße. 401 auf /me ist beim Start normal. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text());
  });
  return errors;
}
