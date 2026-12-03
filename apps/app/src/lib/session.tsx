/**
 * Angemeldeter Nutzer für alle Screens. undefined heißt: wird noch geladen.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from './api.ts';

export interface Me {
  id: string;
  email: string;
  name: string;
  twoFactorEnabled: boolean;
  roles: ('admin' | 'trainer')[];
}

interface Session {
  me: Me | null | undefined;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('GET', '/me'));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setMe(null);
      else throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    await api('POST', '/api/auth/sign-out', {});
    setMe(null);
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
