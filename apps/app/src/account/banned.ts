/**
 * Ein gesperrtes Konto bekommt keine Sitzung, „Konto löschen“ geht deshalb
 * allein mit Adresse und Passwort (#295).
 */
import { network } from '../lib/api.ts';
import { clearLastUser, clearSessionToken } from '../lib/token.ts';
import { deleteOffline } from '../offline/runtime';
import { clearDrafts } from '../workout/saving.ts';

/**
 * Löscht das Konto und danach, was davon auf dem Gerät liegt. `false` heißt:
 * Das Konto ist weg, lokale Daten ließen sich aber nicht vollständig entfernen.
 */
export async function deleteBannedAccount(email: string, password: string): Promise<boolean> {
  await network('POST', '/api/auth/delete-banned-user', { email, password });
  // Ab hier darf nichts mehr als gescheiterte Löschung erscheinen.
  const results = await Promise.allSettled(
    [
      async () => {
        clearDrafts();
      },
      () => deleteOffline(email),
      clearSessionToken,
      clearLastUser,
    ].map((step) => step()),
  );
  return results.every((result) => result.status === 'fulfilled');
}
