/**
 * Anmeldung mit Zwei-Faktor: Code aus der App und Ersatzcodes, gegen die echte
 * API. Der letzte Test geht den Weg von iOS und Android ohne Browser-Cookies nach.
 */
import { type IncomingHttpHeaders, request as httpRequest } from 'node:http';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  type Account,
  API,
  APP_ORIGIN,
  call,
  confirmedAccount,
  signIn,
  submitPastLimit,
  totp,
  visible,
} from './helpers.ts';

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

interface Member {
  account: Account;
  secret: string;
  backupCodes: string[];
}

/** Wie `call`, wartet aber die Grenze der Zwei-Faktor-Wege ab (drei je zehn Sekunden). */
async function patiently<T>(page: Page, path: string, body: unknown): Promise<T> {
  let result: T | undefined;
  await expect(async () => {
    result = await call<T>(page, 'POST', path, body);
  }).toPass({ intervals: [10_500], timeout: 45_000 });
  return result as T;
}

/** Konto mit aktiver Zwei-Faktor-Anmeldung, danach ohne Sitzung. */
async function member(page: Page): Promise<Member> {
  const account = await confirmedAccount('Zoe Zweifach');
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);
  const setup = await patiently<{ totpURI: string; backupCodes: string[] }>(
    page,
    '/api/auth/two-factor/enable',
    { password: account.password },
  );
  const secret = new URL(setup.totpURI).searchParams.get('secret') ?? '';
  await patiently(page, '/api/auth/two-factor/verify-totp', { code: totp(secret) });
  await page.context().clearCookies();
  return { account, secret, backupCodes: setup.backupCodes };
}

/** Erster Schritt: E-Mail und Passwort, bis der zweite erscheint. */
async function toSecondStep(page: Page, account: Account) {
  // Nicht `signIn`: Das wartet auf den Seitenwechsel, den es hier noch nicht gibt.
  await page.goto('anmelden');
  await visible(page.getByLabel('E-Mail', { exact: true })).fill(account.email);
  await visible(page.getByLabel('Passwort', { exact: true })).fill(account.password);
  await submitPastLimit(page, '/api/auth/sign-in/email', () =>
    visible(page.getByRole('button', { name: 'Anmelden', exact: true })).click(),
  );
  await expect(visible(page.getByRole('heading', { name: 'Zweiter Schritt' }))).toBeVisible();
}

const confirm = (page: Page) => visible(page.getByRole('button', { name: 'Bestätigen' }));
const submit = (page: Page, path: 'verify-totp' | 'verify-backup-code') =>
  submitPastLimit(page, `/api/auth/two-factor/${path}`, () => confirm(page).click());
const codeField = (page: Page) => visible(page.getByLabel('Code', { exact: true }));
const backupField = (page: Page) => visible(page.getByLabel('Ersatzcode', { exact: true }));

/** Ein Code, der sicher nicht gilt. */
const wrong = (secret: string) => (totp(secret) === '000000' ? '111111' : '000000');

test('Code aus der App: kurze und falsche Eingabe am Feld, dann angemeldet', async ({ page }) => {
  test.setTimeout(120_000);
  const { account, secret } = await member(page);
  await toSecondStep(page, account);
  await expect(codeField(page)).toBeFocused();

  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/two-factor/')) sent.push(request.method());
  });
  await codeField(page).fill('123');
  await codeField(page).press('Enter');
  await expect(visible(page.getByText('Bitte gib alle sechs Ziffern ein.'))).toBeVisible();
  expect(sent).toEqual([]);

  await codeField(page).fill(wrong(secret));
  await submit(page, 'verify-totp');
  await expect(visible(page.getByText('Der Code stimmt nicht.'))).toBeVisible();
  await expect(codeField(page)).toBeFocused();
  await expect(codeField(page)).toHaveValue('');

  // Eingefügt mit Leerzeichen, wie es Passwort-Apps kopieren.
  const code = totp(secret);
  await codeField(page).fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await submit(page, 'verify-totp');
  await expect(page).toHaveURL(/\/app\/$/);
});

test('Ersatzcode gilt einmal; zurück führt zum ersten Schritt', async ({ page }) => {
  test.setTimeout(180_000);
  const { account, backupCodes } = await member(page);
  const spare = backupCodes[0] ?? '';
  await toSecondStep(page, account);
  await visible(page.getByRole('button', { name: 'Zurück zur Anmeldung' })).click();
  await expect(visible(page.getByLabel('E-Mail', { exact: true }))).toBeFocused();

  await toSecondStep(page, account);
  await visible(page.getByRole('button', { name: 'Ersatzcode verwenden' })).click();
  await expect(backupField(page)).toBeFocused();
  // Ohne Strich abgetippt.
  await backupField(page).fill(spare.replace('-', ''));
  await submit(page, 'verify-backup-code');
  await expect(visible(page.getByText(/Dieser Ersatzcode ist jetzt verbraucht/))).toBeVisible();
  await visible(page.getByRole('button', { name: 'Weiter' })).click();
  await expect(page).toHaveURL(/\/app\/$/);

  await page.context().clearCookies();
  await toSecondStep(page, account);
  await visible(page.getByRole('button', { name: 'Ersatzcode verwenden' })).click();
  await backupField(page).fill(spare);
  await submit(page, 'verify-backup-code');
  await expect(
    visible(page.getByText('Der Ersatzcode stimmt nicht oder ist schon verbraucht.')),
  ).toBeVisible();
});

test('Zweiter Schritt nur mit der Tastatur: umschalten und zurück', async ({ page }) => {
  test.setTimeout(120_000);
  const { account } = await member(page);
  await toSecondStep(page, account);
  await expect(codeField(page)).toBeFocused();

  /** Mit Tab bis zum Ziel, wie ohne Maus. */
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((node) => node === node.ownerDocument.activeElement)) return;
    }
    await expect(target).toBeFocused();
  };
  const button = (name: string) => visible(page.getByRole('button', { name, exact: true }));

  await tabTo(button('Ersatzcode verwenden'));
  await page.keyboard.press('Enter');
  await expect(backupField(page)).toBeFocused();
  await tabTo(button('Code aus der App verwenden'));
  await page.keyboard.press('Space');
  await expect(codeField(page)).toBeFocused();
  await expect(visible(page.getByRole('link', { name: 'info@goldsteinpt.de' }))).toHaveAttribute(
    'href',
    'mailto:info@goldsteinpt.de',
  );

  for (const key of ['Enter', 'Space']) {
    await tabTo(button('Zurück zur Anmeldung'));
    await page.keyboard.press(key);
    await expect(visible(page.getByLabel('E-Mail', { exact: true }))).toBeFocused();
    if (key === 'Enter') await toSecondStep(page, account);
  }
});

test('Zu viele Versuche, offline und abgelaufener Vorgang', async ({ page }) => {
  test.setTimeout(180_000);
  const { account, secret } = await member(page);
  await toSecondStep(page, account);
  await codeField(page).fill(wrong(secret));

  // Ohne Netz.
  await page.context().setOffline(true);
  await confirm(page).click();
  await expect(visible(page.getByText(/^Keine Verbindung/))).toBeVisible();
  await expect(codeField(page)).toBeFocused();
  await expect(codeField(page)).toHaveValue(wrong(secret));
  await page.context().setOffline(false);

  // Rate-Limit: drei Versuche je zehn Sekunden.
  const limited = visible(page.getByText(/^Zu viele Versuche\. Bitte warte zehn Sekunden/));
  for (let attempt = 0; attempt < 5 && !(await limited.isVisible()); attempt += 1) {
    await codeField(page).fill(wrong(secret));
    await confirm(page).click();
    await expect(confirm(page)).not.toHaveAttribute('aria-busy', 'true');
    await page.waitForTimeout(300);
  }
  await expect(limited).toBeVisible();

  // Der Vorgang ist weg (Cookie abgelaufen): zurück zum ersten Schritt mit Hinweis.
  await page.context().clearCookies();
  await page.waitForTimeout(10_500);
  await codeField(page).fill(wrong(secret));
  await submit(page, 'verify-totp');
  await expect(
    visible(page.getByText('Die Anmeldung ist abgelaufen. Bitte melde dich neu an.')),
  ).toBeVisible();
  await expect(visible(page.getByRole('button', { name: 'Anmelden', exact: true }))).toBeVisible();
});

test('Ohne Browser wie auf iOS und Android: Cookie selbst weiterreichen ergibt ein Token', async ({
  request,
}) => {
  test.setTimeout(120_000);
  const account = await confirmedAccount('Nina Nativ');
  // Wie die App: keine Cookie-Ablage, nur die Header, die sie selbst setzt. Nicht `fetch`,
  // das Sec-Fetch-Header wie ein Browser mitschickt.
  const send = (path: string, data: unknown, headers: Record<string, string>) =>
    new Promise<Reply>((resolve, reject) => {
      const options = {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
      };
      const outgoing = httpRequest(`${API}${path}`, options, (response) => {
        let body = '';
        response.on('data', (chunk) => (body += String(chunk)));
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
        });
      });
      outgoing.on('error', reject);
      outgoing.end(JSON.stringify(data));
    });
  const post = async (path: string, data: unknown, headers: Record<string, string> = {}) => {
    for (;;) {
      const reply = await send(path, data, headers);
      if (reply.status !== 429) return reply;
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  };
  const token = (reply: Reply) => String(reply.headers['set-auth-token'] ?? '');

  const login = { email: account.email, password: account.password };
  const first = await post('/api/auth/sign-in/email', login);
  const origin = APP_ORIGIN;
  const authorized = { authorization: `Bearer ${token(first)}`, origin };
  const enabled = await post(
    '/api/auth/two-factor/enable',
    { password: account.password },
    authorized,
  );
  expect(enabled.status, enabled.body).toBe(200);
  const setup = JSON.parse(enabled.body) as { totpURI: string; backupCodes: string[] };
  const secret = new URL(setup.totpURI).searchParams.get('secret') ?? '';
  const activated = await post(
    '/api/auth/two-factor/verify-totp',
    { code: totp(secret) },
    authorized,
  );
  expect(activated.status, activated.body).toBe(200);

  const challenged = await post('/api/auth/sign-in/email', login);
  expect(JSON.parse(challenged.body)).toMatchObject({ twoFactorRedirect: true });
  // Die gelöschte Zwischensitzung darf nicht als Token ankommen.
  expect(token(challenged)).toBe('');
  const cookie = /(?:__Secure-)?gt\.two_factor=[^;,\s]+/.exec(
    (challenged.headers['set-cookie'] ?? []).join(', '),
  )?.[0];
  if (cookie === undefined) throw new Error('kein Zwischen-Cookie');

  const code = { code: setup.backupCodes[0] };
  const path = '/api/auth/two-factor/verify-backup-code';
  // Ohne Herkunft lehnt die API jede Anfrage mit Cookie ab.
  expect((await post(path, code, { cookie })).status).toBe(403);
  const verified = await post(path, code, { cookie, origin });
  expect(verified.status).toBe(200);
  expect(token(verified)).not.toBe('');
  const me = await request.get(`${API}/me`, {
    headers: { authorization: `Bearer ${token(verified)}` },
  });
  expect(me.status()).toBe(200);
});
