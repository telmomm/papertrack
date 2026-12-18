import { useEffect, useState } from 'react';
import { useSession } from './session.ts';
import { store } from './store.ts';

/**
 * Run `query` against the app's store and re-run it whenever the store
 * reports a change. Returns `undefined` while loading, including while the
 * session (and so where the data lives) is still unknown. Errors are thrown
 * during render, so the route's error boundary shows them.
 */
export function useStoreQuery<T>(query: () => Promise<T>, deps: readonly unknown[]): T | undefined {
  const { state } = useSession();
  const waiting = state.status === 'loading';
  const key = JSON.stringify([...deps, store.mode]);
  const [result, setResult] = useState<{ key: string; value?: T; error?: unknown }>();

  useEffect(() => {
    if (waiting) return;
    let active = true;
    let run = 0;
    const load = () => {
      const current = ++run;
      const loadKey = JSON.stringify([...deps, store.mode]);
      query().then(
        (value) => {
          if (active && current === run) setResult({ key: loadKey, value });
        },
        (error: unknown) => {
          if (active && current === run) setResult({ key: loadKey, error });
        },
      );
    };
    load();
    const unsubscribe = store.subscribe(load);
    return () => {
      active = false;
      unsubscribe();
    };
    // `query` is recreated on every render; `deps` says when it really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, ...deps]);

  if (waiting || result?.key !== key) return undefined;
  if (result.error !== undefined) throw result.error;
  return result.value;
}
