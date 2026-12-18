import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { fetchSession, send, SessionContext, type SessionState } from './session.ts';
import { store } from './store.ts';

/** Signed in: the account's data on the server. Otherwise: this browser's data. */
function apply(next: SessionState): SessionState {
  store.setMode(next.status === 'ready' && next.user ? 'server' : 'local');
  return next;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    setState(apply(await fetchSession()));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchSession().then((next) => {
      if (!cancelled) setState(apply(next));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(async () => {
    await send('POST', '/api/v1/auth/logout');
    await refresh();
  }, [refresh]);

  const deleteAccount = useCallback(async () => {
    await send('DELETE', '/api/v1/account');
    await refresh();
  }, [refresh]);

  return (
    <SessionContext value={{ state, refresh, signOut, deleteAccount }}>{children}</SessionContext>
  );
}
