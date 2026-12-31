import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Wie auf iOS und Android, sobald ein Test `device.native` setzt.
const device = vi.hoisted(() => ({
  native: false,
  token: null as string | null,
  cleared: 0,
}));

vi.mock('./token.ts', () => ({
  get usesToken() {
    return device.native;
  },
  sessionToken: () => Promise.resolve(device.token),
  saveSessionToken: () => Promise.resolve(),
  clearSessionToken: () => {
    device.cleared += 1;
    return Promise.resolve();
  },
}));

describe('Meldungen von Better Auth', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('zeigt die ungültige E-Mail deutsch und am Feld', async () => {
    vi.stubGlobal('__DEV__', false);
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ code: 'INVALID_EMAIL', message: 'Invalid email' }), {
          status: 400,
        }),
      ),
    );
    const { network } = await import('./api.ts');
    const { emailProblem, fieldOfProblem } = await import('../account/forms.ts');
    const error = await network('POST', '/api/auth/sign-in/email', {}).catch(
      (caught: unknown) => caught as Error,
    );
    expect((error as Error).message).toBe(emailProblem(''));
    expect(fieldOfProblem((error as Error).message)).toBe('email');
  });
});

describe('Löschen eines gesperrten Kontos', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sagt deutsch, dass ein nicht gesperrtes Konto sich anmelden soll', async () => {
    vi.stubGlobal('__DEV__', false);
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response(JSON.stringify({ code: 'NOT_BANNED' }), { status: 403 })),
    );
    const { network } = await import('./api.ts');
    await expect(network('POST', '/api/auth/delete-banned-user', {})).rejects.toThrow(
      'Dieses Konto ist nicht gesperrt. Melde dich an, um es zu löschen.',
    );
  });
});

describe('Zwei-Faktor-Anmeldung auf iOS und Android', () => {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const answers: Response[] = [];

  beforeEach(() => {
    calls.length = 0;
    Object.assign(device, { native: true, token: null, cleared: 0 });
    vi.stubGlobal('__DEV__', false);
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string> });
      return Promise.resolve(answers.shift() ?? new Response('{}'));
    });
  });

  afterEach(() => {
    device.native = false;
    vi.unstubAllGlobals();
  });

  const challenged = () =>
    new Response(JSON.stringify({ twoFactorRedirect: true }), {
      headers: { 'set-cookie': 'gt.two_factor=abc; Path=/; HttpOnly' },
    });
  const verify = '/api/auth/two-factor/verify-totp';

  it('reicht Cookie und Herkunft an den zweiten Schritt weiter, ohne fremdes Token', async () => {
    const { network } = await import('./api.ts');
    answers.push(challenged());
    await network('POST', '/api/auth/sign-in/email', {});
    device.token = 'anderes-konto';
    await network('POST', verify, { code: '123456' });
    expect(calls[1]?.headers).toMatchObject({
      cookie: 'gt.two_factor=abc',
      origin: 'https://goldsteinpt.de',
    });
    expect(calls[1]?.headers['authorization']).toBeUndefined();
  });

  it.each(['abbrechen', 'abmelden'])('vergisst das Cookie beim %s', async (how) => {
    const { forgetChallenge, network } = await import('./api.ts');
    answers.push(challenged());
    await network('POST', '/api/auth/sign-in/email', {});
    if (how === 'abbrechen') forgetChallenge();
    else await network('POST', '/api/auth/sign-out', {});
    await network('POST', verify, { code: '123456' });
    expect(calls.at(-1)?.headers['cookie']).toBeUndefined();
  });

  it('behält die Sitzung bei einem falschen Code beim Einrichten', async () => {
    const { network } = await import('./api.ts');
    device.token = 'gueltig';
    const rejected = (code: string) => new Response(JSON.stringify({ code }), { status: 401 });
    answers.push(rejected('INVALID_CODE'), rejected('SESSION_EXPIRED'));
    await expect(network('POST', verify, {})).rejects.toThrow('Der Code stimmt nicht.');
    expect(device.cleared).toBe(0);
    await expect(network('GET', '/me')).rejects.toThrow();
    expect(device.cleared).toBe(1);
  });
});
