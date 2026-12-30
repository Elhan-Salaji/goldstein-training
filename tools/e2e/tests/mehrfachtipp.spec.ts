/**
 * Listen, aus denen eine Aktion Zeilen entfernt (#255): Ein Mehrfachtipp auf dieselbe
 * Stelle trifft nie eine zweite Zeile.
 *
 * Alle Tests teilen sich vier Personen, weil die API nur 20 Profile je Stunde und IP erlaubt.
 * Die Moderation steht am Ende: Eine Sperre beendet die Sitzung der gesperrten Person.
 */
import { randomUUID } from 'node:crypto';
import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test';
import {
  type Account,
  API,
  call,
  confirmClick,
  confirmedAccount,
  enableTwoFactor,
  grantRole,
  signIn,
  visible,
} from './helpers.ts';

interface Person {
  account: Account;
  userId: string;
  name: string;
  state: Awaited<ReturnType<BrowserContext['storageState']>> | undefined;
}

/** Die erste Person bestätigt Anfragen selbst, die anderen sind öffentlich. */
const NAMES = ['Olga Ziel', 'Anton Eins', 'Berta Zwei', 'Carl Drei'] as const;
const people: Person[] = [];

/** Seite mit angemeldeter Person; die Sitzung wird über die Tests weiterverwendet. */
async function open(browser: Browser, person: Person): Promise<Page> {
  const context = await browser.newContext(
    person.state === undefined ? {} : { storageState: person.state },
  );
  const page = await context.newPage();
  if (person.state === undefined) {
    await signIn(page, person.account);
    await expect(page).toHaveURL(/\/app\/$/);
    person.state = await context.storageState();
  } else {
    await page.goto('');
    await expect(visible(page.getByRole('heading', { name: /^Hallo/ }))).toBeVisible();
  }
  return page;
}

/** Vier angemeldete Personen ohne Beziehungen untereinander. */
async function cast(browser: Browser): Promise<{ members: Person[]; pages: Page[] }> {
  const pages: Page[] = [];
  for (const [index, name] of NAMES.entries()) {
    const known = people[index];
    if (known !== undefined) {
      pages.push(await open(browser, known));
      continue;
    }
    const person: Person = {
      account: await confirmedAccount(name),
      userId: '',
      name,
      state: undefined,
    };
    const page = await open(browser, person);
    const profile = await call<{ userId: string }>(page, 'PUT', '/profile', {
      username: `u_${randomUUID().slice(0, 8)}`,
      displayName: name,
      privacy: index === 0 ? 'followers' : 'public',
    });
    person.userId = profile.userId;
    people[index] = person;
    pages.push(page);
  }
  for (const [index, page] of pages.entries()) {
    const urls = people
      .filter((_, other) => other !== index)
      .flatMap((other) =>
        [
          `/profiles/${other.userId}/block`,
          `/profiles/${other.userId}/follow`,
          `/followers/${other.userId}`,
        ].map((path) => `${API}${path}`),
      );
    // Meist gibt es nichts zu lösen, die Antworten sind dann egal.
    await page.evaluate(async (list) => {
      for (const url of list) await fetch(url, { method: 'DELETE', credentials: 'include' });
    }, urls);
  }
  return { members: people, pages };
}

function at<T>(list: T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`Kein Eintrag ${String(index)}`);
  return item;
}

/** Fünfmal schnell auf dieselbe Stelle, egal was dort inzwischen liegt. */
async function fiveTaps(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box === null) throw new Error('Ziel nicht sichtbar');
  const page = target.page();
  for (let tap = 0; tap < 5; tap += 1) {
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(800);
}

/** Langsames Netz: Die Zeile steht noch da, wenn der zweite Tipp kommt. */
async function slowWrites(page: Page, url: RegExp): Promise<void> {
  await page.route(url, async (route) => {
    if (route.request().method() !== 'OPTIONS') {
      await new Promise((done) => setTimeout(done, 900));
    }
    await route.continue();
  });
}

/** Aufräumen auch nach einem Fehlschlag, sonst scheitert die Wiederholung an Resten. */
let cleanup: (() => Promise<void>) | undefined;

test.afterEach(async () => {
  const run = cleanup;
  cleanup = undefined;
  await run?.();
});

/** Schreibende Aufrufe der App, ab jetzt. */
function writes(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'POST' || request.method() === 'DELETE') {
      seen.push(`${request.method()} ${pathname}`);
    }
  });
  return seen;
}

test('Folge-Anfragen: höchstens eine je Mehrfachtipp, nur die gemeinte Person', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { members, pages } = await cast(browser);
  const page = at(pages, 0);
  for (const other of pages.slice(1)) {
    await call(other, 'POST', `/profiles/${at(members, 0).userId}/follow`);
  }
  const pending = () =>
    call<{ userId: string; displayName: string }[]>(page, 'GET', '/follow-requests');
  await page.goto('community/anfragen');
  const decline = page.getByRole('button', { name: /^Anfrage von .+ ablehnen$/ });
  await expect(decline).toHaveCount(3);
  const meant = at(await pending(), 0);

  const sent = writes(page);
  await fiveTaps(
    visible(page.getByRole('button', { name: `Anfrage von ${meant.displayName} ablehnen` })),
  );
  expect(sent).toEqual([]);

  // Bestätigen und gleich weitertippen: genau diese Anfrage, sonst nichts.
  await page.goto('community/anfragen');
  await visible(
    page.getByRole('button', { name: `Anfrage von ${meant.displayName} ablehnen` }),
  ).click();
  const confirm = visible(page.getByRole('button', { name: 'Anfrage ablehnen', exact: true }));
  await page.waitForTimeout(600);
  await fiveTaps(confirm);
  expect(sent).toEqual([`POST /follow-requests/${meant.userId}/decline`]);
  await expect(page).toHaveURL(/\/community\/anfragen$/);
  expect(await pending()).toHaveLength(2);

  // Annehmen hat keine Rückfrage: trotzdem nur diese eine Zeile.
  await page.waitForTimeout(600);
  sent.length = 0;
  const next = at(await pending(), 0);
  await slowWrites(page, /\/follow-requests\/.+\/accept$/);
  await fiveTaps(
    visible(page.getByRole('button', { name: `Anfrage von ${next.displayName} annehmen` })),
  );
  expect(sent).toEqual([`POST /follow-requests/${next.userId}/accept`]);
  await expect(page.getByRole('button', { name: /annehmen$/ })).toHaveCount(1);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await expect(page.getByText('Nicht gefunden.')).toHaveCount(0);
  await expect(page).toHaveURL(/\/community\/anfragen$/);
  expect(await pending()).toHaveLength(1);
});

test('Follower und Blockierte: Folgetipps treffen keine zweite Zeile', async ({ browser }) => {
  test.setTimeout(180_000);
  const { members, pages } = await cast(browser);
  const owner = at(members, 1);
  const page = at(pages, 1);
  const others = [0, 2, 3].map((index) => at(members, index));
  for (const index of [0, 2, 3]) {
    await call(at(pages, index), 'POST', `/profiles/${owner.userId}/follow`);
  }

  await page.goto('community/follower');
  const remove = page.getByRole('button', { name: /als Follower entfernen$/ });
  await expect(remove).toHaveCount(3);
  await remove.first().click();
  const sent = writes(page);
  await page.waitForTimeout(600);
  await fiveTaps(visible(page.getByRole('button', { name: 'Follower entfernen', exact: true })));
  expect(sent).toHaveLength(1);
  await expect(page).toHaveURL(/\/community\/follower$/);
  await expect(remove).toHaveCount(2);

  for (const other of others) await call(page, 'POST', `/profiles/${other.userId}/block`);
  await page.goto('community/blockiert');
  const unblock = page.getByRole('button', { name: /^Blockierung von .+ aufheben$/ });
  await expect(unblock).toHaveCount(3);
  sent.length = 0;
  await slowWrites(page, /\/profiles\/.+\/block$/);
  await fiveTaps(unblock.first());
  expect(sent).toHaveLength(1);
  await expect(unblock).toHaveCount(2);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await expect(page.getByText('Nicht gefunden.')).toHaveCount(0);
});

test('Entfolgen bei privatem Profil fragt nach, Abbrechen gibt den Fokus zurück', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { members, pages } = await cast(browser);
  const star = at(members, 0);
  const fan = at(members, 2);
  const page = at(pages, 2);
  await call(page, 'POST', `/profiles/${star.userId}/follow`);
  await call(at(pages, 0), 'POST', `/follow-requests/${fan.userId}/accept`);
  await page.goto(`community/person/${star.userId}`);
  const sent = writes(page);
  const unfollow = visible(page.getByRole('button', { name: 'Entfolgen', exact: true }));

  await unfollow.click();
  await visible(page.getByRole('button', { name: 'Behalten' })).click();
  await expect(unfollow).toBeFocused();

  const more = visible(page.getByRole('button', { name: 'Weitere Aktionen: Melden, Blockieren' }));
  for (const leave of ['Abbrechen', 'Escape']) {
    await page.waitForTimeout(600);
    await more.click();
    await visible(page.getByRole('button', { name: 'Blockieren', exact: true })).click();
    await expect(visible(page.getByText(/blockieren\? Ihr folgt euch/))).toBeFocused();
    if (leave === 'Escape') await page.keyboard.press('Escape');
    else await visible(page.getByRole('button', { name: 'Abbrechen' })).click();
    await expect(more).toBeFocused();
  }
  expect(sent).toEqual([]);

  await page.waitForTimeout(600);
  await unfollow.click();
  await confirmClick(visible(page.getByRole('button', { name: 'Nicht mehr folgen' })));
  await expect(visible(page.getByRole('button', { name: 'Folgen', exact: true }))).toBeFocused();
  expect(sent).toEqual([`DELETE /profiles/${star.userId}/follow`]);
});

test('Moderation: Mehrfachtipp entscheidet nie zwei Meldungen und hebt nie zwei Sperren auf', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { members, pages } = await cast(browser);
  for (const [index, reason] of [
    [1, 'Erste Meldung'],
    [2, 'Zweite Meldung'],
    [3, 'Dritte Meldung'],
  ] as const) {
    await call(at(pages, 0), 'POST', '/reports', {
      targetType: 'user',
      targetId: at(members, index).userId,
      reason,
    });
  }

  const admin = await (await browser.newContext()).newPage();
  const account = await confirmedAccount('Adele Admin');
  grantRole(account.email, 'admin');
  await signIn(admin, account);
  await expect(admin).toHaveURL(/\/admin\/zwei-faktor$/);
  await enableTwoFactor(admin, account.password);
  await expect(admin).toHaveURL(/\/admin\/uebungen$/);
  const reports = () => call<{ id: string }[]>(admin, 'GET', '/admin/reports?status=open');
  const bans = () => call<{ user: { userId: string } }[]>(admin, 'GET', '/admin/bans');
  // Andere Tests erwarten eine leere Moderation in derselben Datenbank, und die
  // gespeicherten Sitzungen der Gesperrten sind ungültig.
  cleanup = async () => {
    for (const report of await reports()) {
      await call(admin, 'POST', `/admin/reports/${report.id}/decision`, { decision: 'dismiss' });
    }
    for (const entry of await bans()) {
      await call(admin, 'DELETE', `/admin/bans/${entry.user.userId}`);
    }
    people.length = 0;
  };

  await admin.goto('admin/meldungen');
  const dismiss = admin.getByRole('button', { name: /^Meldung zu .+ abweisen$/ });
  await expect(dismiss.first()).toBeVisible();
  const before = (await reports()).length;
  const sent = writes(admin);
  await fiveTaps(dismiss.first());
  expect(sent).toEqual([]);
  await admin.goto('admin/meldungen');
  await dismiss.first().click();
  await admin.waitForTimeout(600);
  await fiveTaps(visible(admin.getByRole('button', { name: 'Meldung abweisen', exact: true })));
  expect(sent).toHaveLength(1);
  expect(await reports()).toHaveLength(before - 1);

  // „Sperren“: Weder der Mehrfachtipp auf den Auslöser noch ein sofortiger auf „Konto sperren“
  // sperrt ein zweites Konto.
  const ban = admin.getByRole('button', { name: /^@.+ sperren \(/ }).first();
  await admin.waitForTimeout(600);
  sent.length = 0;
  await fiveTaps(ban);
  expect(sent).toEqual([]);
  await admin.goto('admin/meldungen');
  await ban.click();
  await admin.waitForTimeout(600);
  await fiveTaps(visible(admin.getByRole('button', { name: 'Konto sperren', exact: true })));
  expect(sent).toHaveLength(1);

  // Zweite Sperre, dann „Aufheben“ fünfmal: nur eine fällt.
  const left = (await reports())[0];
  if ((await bans()).length < 2 && left !== undefined) {
    await call(admin, 'POST', `/admin/reports/${left.id}/decision`, {
      decision: 'ban',
      reason: 'Test',
    });
  }
  await expect.poll(async () => (await bans()).length).toBe(2);
  await admin.goto('admin/sperren');
  const lift = admin.getByRole('button', { name: /^Sperre von .+ aufheben$/ });
  await expect(lift).toHaveCount(2);
  sent.length = 0;
  await slowWrites(admin, /\/admin\/bans\/.+/);
  await fiveTaps(lift.first());
  expect(sent).toHaveLength(1);
  await expect(lift).toHaveCount(1);
  await expect(visible(admin.getByRole('heading', { name: 'Sperren' }))).toBeFocused();
  await expect(admin.getByText('Nicht gefunden.')).toHaveCount(0);
});
