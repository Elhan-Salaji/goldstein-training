import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./token.ts', () => ({
  usesToken: false,
  sessionToken: () => Promise.resolve(null),
  saveSessionToken: () => Promise.resolve(),
  clearSessionToken: () => Promise.resolve(),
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
