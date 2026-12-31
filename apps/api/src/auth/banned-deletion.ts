/**
 * Ein gesperrtes Konto bekommt keine Sitzung, „Konto löschen“ braucht aber eine.
 * Dieser Endpunkt nimmt stattdessen Adresse und Passwort und löscht nur, er
 * meldet niemanden an (#295).
 */
import { BASE_ERROR_CODES } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import * as z from 'zod';

export interface BannedDeletion {
  isBanned(userId: string): Promise<boolean>;
  /** Dieselben Schritte vor und nach dem Löschen wie bei /delete-user. */
  before(userId: string): Promise<void>;
  after(user: { id: string; email: string; name: string }): Promise<void>;
}

export function bannedDeletion({ isBanned, before, after }: BannedDeletion) {
  return {
    id: 'banned-deletion',
    endpoints: {
      deleteBannedUser: createAuthEndpoint(
        '/delete-banned-user',
        {
          method: 'POST',
          body: z.object({ email: z.email(), password: z.string().min(1).max(128) }),
        },
        async (ctx) => {
          const { email, password } = ctx.body;
          const found = await ctx.context.internalAdapter.findUserByEmail(email.toLowerCase(), {
            includeAccounts: true,
          });
          const hash = found?.accounts.find((entry) => entry.providerId === 'credential')?.password;
          if (found === null || !hash) {
            // Gleiche Laufzeit wie mit Konto.
            await ctx.context.password.hash(password);
            throw APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
          }
          if (!(await ctx.context.password.verify({ hash, password }))) {
            throw APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
          }
          // Erst nach dem Passwort, sonst verriete die Antwort, wer gesperrt ist.
          if (!(await isBanned(found.user.id))) {
            throw APIError.from('FORBIDDEN', {
              message: 'Dieses Konto ist nicht gesperrt. Melde dich an, um es zu löschen.',
              code: 'NOT_BANNED',
            });
          }
          await before(found.user.id);
          await ctx.context.internalAdapter.deleteUser(found.user.id);
          await after(found.user);
          return ctx.json({ success: true });
        },
      ),
    },
  };
}
