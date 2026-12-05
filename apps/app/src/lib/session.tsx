/**
 * Angemeldeter Nutzer für alle Screens. undefined heißt: wird noch geladen.
 */
import type { FeatureState } from '@gt/contracts';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { pendingChanges, startOffline, stopOffline, syncNow } from '../offline/runtime';
import { api, ApiError } from './api.ts';
import { clearLastUser, clearSessionToken, lastUser, saveLastUser, sessionToken } from './token.ts';

export interface Me {
  id: string;
  email: string;
  name: string;
  twoFactorEnabled: boolean;
  roles: ('admin' | 'trainer')[];
  /** Schalter für Funktionen (#110). Fehlt in älteren Caches, siehe hasFeature. */
  features?: Partial<FeatureState>;
}

interface Session {
  me: Me | null | undefined;
  /** Lädt den Nutzer neu und gibt ihn zurück (null = abgemeldet). */
  refresh: () => Promise<Me | null>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const refresh = useCallback(async (): Promise<Me | null> => {
    try {
      const loaded = await api<Me>('GET', '/me');
      await saveLastUser(loaded);
      await startOffline(loaded.id);
      setMe(loaded);
      return loaded;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await stopOffline();
        await clearLastUser();
        setMe(null);
        return null;
      }
      // Ohne Netz, aber mit Token: weiter mit dem zuletzt bekannten Nutzer (nur nativ).
      if (error instanceof ApiError && error.status === 0 && (await sessionToken()) !== null) {
        const known = await lastUser<Me>();
        if (known !== null) {
          await startOffline(known.id);
          setMe(known);
          return known;
        }
      }
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    // Offline eingetragene Workouts erst übertragen, sonst gingen sie beim Abmelden verloren.
    await syncNow();
    const open = await pendingChanges();
    if (open > 0) {
      throw new ApiError(
        0,
        `${String(open)} Änderungen sind noch nicht übertragen. Bitte mit Internet erneut abmelden.`,
      );
    }
    try {
      await api('POST', '/api/auth/sign-out', {});
    } finally {
      // Auch ohne Netz: Das Gerät vergisst die Sitzung sofort.
      await stopOffline();
      await clearSessionToken();
      await clearLastUser();
      setMe(null);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => {
      setMe(null);
    });
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ me, refresh, signOut }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (session === null) throw new Error('SessionProvider fehlt');
  return session;
}
