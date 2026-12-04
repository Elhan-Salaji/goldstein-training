/**
 * Angemeldeter Nutzer für alle Screens. undefined heißt: wird noch geladen.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from './api.ts';
import { clearSessionToken } from './token.ts';

export interface Me {
  id: string;
  email: string;
  name: string;
  twoFactorEnabled: boolean;
  roles: ('admin' | 'trainer')[];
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
      setMe(loaded);
      return loaded;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setMe(null);
        return null;
      }
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api('POST', '/api/auth/sign-out', {});
    } finally {
      // Auch ohne Netz: Das Gerät vergisst die Sitzung sofort.
      await clearSessionToken();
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
