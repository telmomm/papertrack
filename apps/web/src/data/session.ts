import { createContext, useContext } from 'react';

export interface SessionUser {
  orcid: string;
  displayName: string | null;
}

export type SessionState =
  | { status: 'loading' }
  /** No PaperTrack server answers (browser-only deployment, or it is down). */
  | { status: 'unavailable' }
  | { status: 'ready'; user: SessionUser | null; signIn: { orcid: boolean; dev: boolean } };

export interface Session {
  state: SessionState;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

const ORCID_ID = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

function parseSession(body: unknown): SessionState | null {
  if (typeof body !== 'object' || body === null) return null;
  const { user, signIn } = body as { user?: unknown; signIn?: unknown };
  if (typeof signIn !== 'object' || signIn === null) return null;
  const { orcid, dev } = signIn as { orcid?: unknown; dev?: unknown };
  let parsedUser: SessionUser | null = null;
  if (user !== null) {
    if (typeof user !== 'object' || user === undefined) return null;
    const candidate = user as { orcid?: unknown; displayName?: unknown };
    if (typeof candidate.orcid !== 'string' || !ORCID_ID.test(candidate.orcid)) return null;
    parsedUser = {
      orcid: candidate.orcid,
      displayName: typeof candidate.displayName === 'string' ? candidate.displayName : null,
    };
  }
  return {
    status: 'ready',
    user: parsedUser,
    signIn: { orcid: orcid === true, dev: dev === true },
  };
}

export async function fetchSession(): Promise<SessionState> {
  try {
    const response = await fetch('/api/v1/session', {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return { status: 'unavailable' };
    return parseSession(await response.json()) ?? { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function send(method: 'POST' | 'DELETE', path: string) {
  const response = await fetch(path, { method, credentials: 'same-origin' });
  if (!response.ok && response.status !== 401) {
    throw new Error(`The server answered ${response.status}.`);
  }
}

/** Where the browser goes to sign in; it comes back to `returnTo`. */
export function signInUrl(returnTo: string, method: 'orcid' | 'dev' = 'orcid'): string {
  const path = method === 'dev' ? '/api/v1/auth/dev' : '/api/v1/auth/orcid/start';
  return `${path}?${new URLSearchParams({ returnTo })}`;
}

export const SessionContext = createContext<Session>({
  state: { status: 'unavailable' },
  refresh: async () => {},
  signOut: async () => {},
  deleteAccount: async () => {},
});

export function useSession(): Session {
  return useContext(SessionContext);
}
