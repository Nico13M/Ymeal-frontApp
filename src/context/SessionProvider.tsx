import { subscribeSessionEvents } from '@/src/lib/session-events';
import { AuthSession, clearSession, getSession, verifyStoredSession } from '@/src/services/auth';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

type SessionState = { checking: boolean; session: AuthSession | null; error: string | null };
const SessionContext = createContext<(SessionState & { retry: () => void }) | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<SessionState>({ checking: true, session: null, error: null });
  const generation = useRef(0);
  const invalidate = useCallback(() => ++generation.current, []);

  const checkSession = useCallback(async () => {
    const request = invalidate();
    try {
      const session = await verifyStoredSession();
      if (request === generation.current) setState({ checking: false, session, error: null });
    } catch {
      if (request === generation.current) {
        setState({ checking: false, session: null, error: 'Impossible de vérifier ta connexion. Vérifie ton réseau puis réessaie.' });
      }
    }
  }, [invalidate]);

  useEffect(() => {
    const unsubscribe = subscribeSessionEvents((event) => {
      if (event.type === 'updated') {
        invalidate();
        setState({ checking: false, session: event.session, error: null });
      } else {
        void (async () => {
          const current = await getSession();
          const expected = event.token ?? '__cookie_session__';
          if (current?.token === expected) await clearSession();
        })().catch(() => undefined);
      }
    });
    void Promise.resolve().then(checkSession);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void checkSession();
    });
    return () => {
      invalidate();
      unsubscribe();
      subscription.remove();
    };
  }, [checkSession, invalidate]);

  useEffect(() => {
    const expiresAt = state.session?.expiresAt;
    if (expiresAt === undefined) return;
    // getSession discards expired tokens before any API call, including after app sleep.
    const timer = setTimeout(() => { void checkSession(); }, Math.max(0, expiresAt - Date.now()) + 10);
    return () => clearTimeout(timer);
  }, [state.session, checkSession]);

  const retry = useCallback(() => {
    setState({ checking: true, session: null, error: null });
    void checkSession();
  }, [checkSession]);

  return <SessionContext.Provider value={{ ...state, retry }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
}
