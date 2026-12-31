/** Ein gesperrtes Konto löscht sich von der Anmeldung aus (#295). */
import { randomBytes } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  call,
  confirmClick,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  submitPastLimit,
  visible,
} from './helpers.ts';

async function loggedIn(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const account = await confirmedAccount(name);
  await signIn(page, account);
  await expect(page).toHaveURL(/\/app\/$/);
  const profile = await call<{ userId: string }>(page, 'PUT', '/profile', {
    username: `u_${randomBytes(4).toString('hex')}`,
    displayName: name,
    privacy: 'public',
  });
  return { page, account, userId: profile.userId };
}

/** Meldung und Entscheidung wie in der Moderation, nur ohne Oberfläche. */
async function ban(browser: Browser, userId: string, reporter: Page): Promise<void> {
  await call(reporter, 'POST', '/reports', {
    targetType: 'user',
    targetId: userId,
    reason: 'E2E Sperre',
  });
  const admin = await (await browser.newContext()).newPage();
  const account = await confirmedAccount('Ada Sperrt');
  grantRole(account.email, 'admin');
  await signIn(admin, account);
  await expect(admin).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(admin, account.password);
  await expect(admin).toHaveURL(/\/admin\/uebungen$/);
  const reports = await call<{ id: string; targetId: string }[]>(
    admin,
    'GET',
    '/admin/reports?status=open',
  );
  const report = reports.find((entry) => entry.targetId === userId);
  await call(admin, 'POST', `/admin/reports/${report?.id ?? ''}/decision`, {
    decision: 'ban',
    reason: 'E2E',
  });
}

test('Gesperrtes Konto: Löschen unter der Sperrmeldung', async ({ browser }) => {
  test.setTimeout(180_000);
  const victim = await loggedIn(browser, 'Gil Gesperrt');
  const reporter = await loggedIn(browser, 'Mia Meldet');
  await ban(browser, victim.userId, reporter.page);

  const page = await (await browser.newContext()).newPage();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('anmelden');
  const password = visible(page.getByLabel('Passwort', { exact: true }));
  await visible(page.getByLabel('E-Mail', { exact: true })).fill(victim.account.email);
  await password.fill(victim.account.password);
  const open = page.getByRole('button', { name: 'Konto löschen', exact: true });
  await expect(open).toHaveCount(0);
  await submitPastLimit(page, '/api/auth/sign-in/email', () =>
    page.getByRole('button', { name: 'Anmelden', exact: true }).click(),
  );
  await expect(page.getByText('Dieses Konto ist gesperrt.')).toBeVisible();

  await open.click();
  await expect(page.getByText(/schreib an info@goldsteinpt\.de/)).toBeVisible();
  const confirmation = page.getByLabel('Passwort zur Bestätigung', { exact: true });
  await expect(confirmation).toHaveValue('');
  const confirm = page.getByRole('button', { name: 'Konto endgültig löschen' });
  await confirmClick(confirm);
  await expect(page.getByText('Bitte gib dein Passwort ein.')).toBeVisible();

  await confirmation.fill('falsches-passwort-123');
  await confirmClick(confirm);
  await expect(page.getByText('E-Mail oder Passwort stimmt nicht.')).toBeVisible();

  await confirmation.fill(victim.account.password);
  await confirmClick(confirm);
  await expect(page.getByText('Dein Konto wurde gelöscht.')).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await expect(password).toHaveValue('');
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(victim.account.password);

  await password.fill(victim.account.password);
  await submitPastLimit(page, '/api/auth/sign-in/email', () =>
    page.getByRole('button', { name: 'Anmelden', exact: true }).click(),
  );
  await expect(page.getByText('E-Mail oder Passwort stimmt nicht.')).toBeVisible();
});
