import type { AccountUser, AuthStore } from '@papertrack/db';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { ORCID_ID, type OrcidClient } from './orcid.ts';
import { hashToken, newToken, safeEqual, safeReturnPath } from './tokens.ts';

export interface AuthOptions {
  store: AuthStore;
  /** null when no ORCID client is configured: sign-in is disabled. */
  orcid: OrcidClient | null;
  /** Public origin of the app; decides cookie security and allowed Origin. */
  publicUrl: string;
  sessionDays: number;
  /** Development only: `GET /auth/dev?orcid=…` signs in without ORCID. */
  devLogin?: boolean;
  now?: () => Date;
}

export interface SessionInfo {
  user: AccountUser;
  id: string;
}

export type AuthEnv = { Variables: { session: SessionInfo | null } };

const DAY_MS = 86_400_000;
const STATE_TTL_SECONDS = 600;

function log(msg: string, fields: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ level: 'info', msg, ...fields }));
}

export function cookieNames(publicUrl: string) {
  const secure = publicUrl.startsWith('https://');
  // `__Host-` cookies must be Secure, so plain-HTTP development uses plain names.
  return {
    secure,
    session: secure ? '__Host-pt_session' : 'pt_session',
    state: secure ? '__Host-pt_oauth' : 'pt_oauth',
  };
}

/**
 * Requests that change something must come from the app itself: the Origin
 * header (or Sec-Fetch-Site) is checked, on top of SameSite cookies.
 */
export function sameOriginWrites(publicUrl: string): MiddlewareHandler {
  const allowed = new URL(publicUrl).origin;
  return async (c, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) return next();
    const origin = c.req.header('origin');
    const ok = origin ? origin === allowed : c.req.header('sec-fetch-site') === 'same-origin';
    if (!ok) {
      return c.json({ error: { code: 'forbidden', message: 'Cross-site request refused.' } }, 403);
    }
    return next();
  };
}

/** Sign-in with ORCID, sessions and account deletion. */
export function createAuth(options: AuthOptions) {
  const now = options.now ?? (() => new Date());
  const names = cookieNames(options.publicUrl);
  const sessionMs = options.sessionDays * DAY_MS;
  const cookieBase = {
    path: '/',
    httpOnly: true,
    secure: names.secure,
    sameSite: 'Lax',
  } as const;

  function setSessionCookie(c: Context, token: string) {
    setCookie(c, names.session, token, {
      ...cookieBase,
      maxAge: Math.floor(sessionMs / 1000),
    });
  }

  function clearSessionCookie(c: Context) {
    deleteCookie(c, names.session, cookieBase);
  }

  async function startSession(c: Context, orcid: string, displayName: string | null) {
    const user = await options.store.signIn({ orcid, displayName });
    const token = newToken();
    await options.store.createSession({
      id: hashToken(token),
      userId: user.id,
      expiresAt: new Date(now().getTime() + sessionMs),
    });
    setSessionCookie(c, token);
    log('signed in', { user: user.id });
  }

  const signInError = (c: Context, code: string) => c.redirect(`/account?signin=${code}`, 302);

  /** Reads the session cookie; renews sessions past half their lifetime. */
  const session: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', null);
    const token = getCookie(c, names.session);
    if (token) {
      const id = hashToken(token);
      const found = await options.store.findSession(id);
      if (found) {
        c.set('session', { user: found.user, id });
        const remaining = new Date(found.expiresAt).getTime() - now().getTime();
        if (remaining < sessionMs / 2) {
          await options.store.extendSession(id, new Date(now().getTime() + sessionMs));
          setSessionCookie(c, token);
        }
      } else {
        clearSessionCookie(c);
      }
    }
    await next();
  };

  const routes = new Hono<AuthEnv>();

  routes.get('/session', (c) => {
    const current = c.get('session');
    return c.json({
      user: current ? { orcid: current.user.orcid, displayName: current.user.displayName } : null,
      signIn: { orcid: options.orcid !== null, dev: Boolean(options.devLogin) },
    });
  });

  routes.get('/auth/orcid/start', (c) => {
    if (!options.orcid) return signInError(c, 'unavailable');
    const state = newToken();
    const returnTo = safeReturnPath(c.req.query('returnTo'));
    setCookie(c, names.state, `${state}.${Buffer.from(returnTo).toString('base64url')}`, {
      ...cookieBase,
      maxAge: STATE_TTL_SECONDS,
    });
    return c.redirect(options.orcid.authorizeUrl(state), 302);
  });

  routes.get('/auth/orcid/callback', async (c) => {
    if (!options.orcid) return signInError(c, 'unavailable');
    const saved = getCookie(c, names.state);
    deleteCookie(c, names.state, cookieBase);
    const [expected, encodedReturn] = saved?.split('.') ?? [];
    const state = c.req.query('state');
    if (!expected || !state || !safeEqual(expected, state)) return signInError(c, 'expired');
    if (c.req.query('error')) return signInError(c, 'denied');
    const code = c.req.query('code');
    if (!code) return signInError(c, 'failed');

    let identity;
    try {
      identity = await options.orcid.exchangeCode(code);
    } catch (error) {
      console.error(
        JSON.stringify({ level: 'warn', msg: 'orcid exchange failed', error: String(error) }),
      );
      return signInError(c, 'failed');
    }
    await startSession(c, identity.orcid, identity.name);
    const returnTo = safeReturnPath(
      encodedReturn ? Buffer.from(encodedReturn, 'base64url').toString() : '/',
    );
    return c.redirect(returnTo, 302);
  });

  if (options.devLogin) {
    routes.get('/auth/dev', async (c) => {
      const orcid = c.req.query('orcid') ?? '0000-0000-0000-0000';
      if (!ORCID_ID.test(orcid))
        return c.json({ error: { code: 'invalid_input', message: 'Bad ORCID iD.' } }, 400);
      await startSession(c, orcid, c.req.query('name') ?? 'Development user');
      return c.redirect(safeReturnPath(c.req.query('returnTo')), 302);
    });
  }

  routes.post('/auth/logout', async (c) => {
    const current = c.get('session');
    if (current) await options.store.deleteSession(current.id);
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  routes.delete('/account', async (c) => {
    const current = c.get('session');
    if (!current) {
      return c.json({ error: { code: 'unauthorized', message: 'Sign in first.' } }, 401);
    }
    await options.store.deleteUser(current.user.id);
    clearSessionCookie(c);
    log('account deleted', { user: current.user.id });
    return c.body(null, 204);
  });

  return { session, routes };
}
