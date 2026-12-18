import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { fetchSession, send, SessionContext, type SessionState } from './session.ts';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    setState(await fetchSession());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchSession().then((next) => {
      if (!cancelled) setState(next);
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
