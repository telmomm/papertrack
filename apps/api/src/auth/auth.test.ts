import { describe, expect, it, vi } from 'vitest';
import { cookieHeader, cookiesFrom, PUBLIC_URL, testApp } from '../test/fakes.ts';
import { createOrcidClient } from './orcid.ts';
import { hashToken, safeReturnPath } from './tokens.ts';

type App = ReturnType<typeof testApp>['app'];

/** Runs the whole ORCID round trip and returns the session cookies. */
async function signIn(app: App, returnTo = '/manuscripts') {
  const start = await app.request(
    `/api/v1/auth/orcid/start?returnTo=${encodeURIComponent(returnTo)}`,
  );
  expect(start.status).toBe(302);
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const callback = await app.request(`/api/v1/auth/orcid/callback?code=good&state=${state}`, {
    headers: { cookie: cookieHeader(cookiesFrom(start)) },
  });
  return { callback, cookies: cookiesFrom(callback) };
}

const write = (cookies: Record<string, string>, method = 'POST') => ({
  method,
  headers: { cookie: cookieHeader(cookies), origin: PUBLIC_URL },
});

describe('sign-in with ORCID', () => {
  it('signs in, returns to the page and exposes the session', async () => {
    const { app, memory } = testApp();
    const { callback, cookies } = await signIn(app);

    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toBe('/manuscripts');
    const setCookie = callback.headers.getSetCookie().join('\n');
    expect(setCookie).toMatch(/__Host-pt_session=[^;]+;.*HttpOnly/);
    expect(setCookie).toMatch(/__Host-pt_session=[^;]+;.*Secure/);
    expect(setCookie).toMatch(/__Host-pt_session=[^;]+;.*SameSite=Lax/);

    // Only the hash of the token is stored.
    const token = cookies['__Host-pt_session']!;
    expect(memory.sessions.has(hashToken(token))).toBe(true);
    expect(memory.sessions.has(token)).toBe(false);

    const session = await app.request('/api/v1/session', {
      headers: { cookie: cookieHeader(cookies) },
    });
    expect(await session.json()).toEqual({
      user: { orcid: '0000-0002-1825-0097', displayName: 'Ada Example' },
      signIn: { orcid: true, dev: false },
    });
  });

  it('reports no user without a session', async () => {
    const { app } = testApp();
    const response = await app.request('/api/v1/session');
    expect(await response.json()).toMatchObject({ user: null });
  });

  it('refuses a callback whose state does not match', async () => {
    const { app, orcid } = testApp();
    const start = await app.request('/api/v1/auth/orcid/start');
    const callback = await app.request('/api/v1/auth/orcid/callback?code=good&state=forged', {
      headers: { cookie: cookieHeader(cookiesFrom(start)) },
    });
    expect(callback.headers.get('location')).toBe('/account?signin=expired');
    expect(orcid.exchanged).toEqual([]);
  });

  it('refuses a callback without the state cookie', async () => {
    const { app } = testApp();
    const callback = await app.request('/api/v1/auth/orcid/callback?code=good&state=x');
    expect(callback.headers.get('location')).toBe('/account?signin=expired');
  });

  it('handles a user who cancels at ORCID', async () => {
    const { app } = testApp();
    const start = await app.request('/api/v1/auth/orcid/start');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const callback = await app.request(
      `/api/v1/auth/orcid/callback?error=access_denied&state=${state}`,
      { headers: { cookie: cookieHeader(cookiesFrom(start)) } },
    );
    expect(callback.headers.get('location')).toBe('/account?signin=denied');
  });

  it('never redirects outside the app after sign-in', async () => {
    const { app } = testApp();
    const { callback } = await signIn(app, '//evil.example/');
    expect(callback.headers.get('location')).toBe('/');
    for (const bad of ['https://evil.example', '//evil', '/\\evil', 'evil', '/a b']) {
      expect(safeReturnPath(bad)).toBe('/');
    }
    expect(safeReturnPath('/submissions/1?x=y')).toBe('/submissions/1?x=y');
  });

  it('is disabled without an ORCID client', async () => {
    const { app } = testApp({ orcid: null });
    const start = await app.request('/api/v1/auth/orcid/start');
    expect(start.headers.get('location')).toBe('/account?signin=unavailable');
    const session = await app.request('/api/v1/session');
    expect(await session.json()).toMatchObject({ signIn: { orcid: false } });
  });

  it('uses plain cookie names over plain HTTP (development)', async () => {
    const { app } = testApp({ publicUrl: 'http://localhost:5173' });
    const { cookies } = await signIn(app);
    expect(cookies['pt_session']).toBeTruthy();
  });
});

describe('sessions', () => {
  it('signs out', async () => {
    const { app, memory } = testApp();
    const { cookies } = await signIn(app);
    const response = await app.request('/api/v1/auth/logout', write(cookies));
    expect(response.status).toBe(204);
    expect(memory.sessions.size).toBe(0);
    const session = await app.request('/api/v1/session', {
      headers: { cookie: cookieHeader(cookies) },
    });
    expect(await session.json()).toMatchObject({ user: null });
  });

  it('expire, and are renewed past half their lifetime', async () => {
    let clock = new Date('2026-01-01T00:00:00Z');
    const { app, memory } = testApp({ now: () => clock });
    const { cookies } = await signIn(app);
    const id = hashToken(cookies['__Host-pt_session']!);

    clock = new Date('2026-01-20T00:00:00Z'); // 19 of 30 days used
    await app.request('/api/v1/session', { headers: { cookie: cookieHeader(cookies) } });
    expect(memory.sessions.get(id)!.expiresAt.toISOString()).toBe('2026-02-19T00:00:00.000Z');

    clock = new Date('2026-03-01T00:00:00Z');
    const expired = await app.request('/api/v1/session', {
      headers: { cookie: cookieHeader(cookies) },
    });
    expect(await expired.json()).toMatchObject({ user: null });
  });

  it('refuses cross-site writes', async () => {
    const { app, memory } = testApp();
    const { cookies } = await signIn(app);
    const response = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { cookie: cookieHeader(cookies), origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    const noOrigin = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { cookie: cookieHeader(cookies) },
    });
    expect(noOrigin.status).toBe(403);
    expect(memory.sessions.size).toBe(1);
  });
});

describe('account deletion', () => {
  it('deletes the user and their sessions', async () => {
    const { app, memory } = testApp();
    const { cookies } = await signIn(app);
    const response = await app.request('/api/v1/account', write(cookies, 'DELETE'));
    expect(response.status).toBe(204);
    expect(memory.users.size).toBe(0);
    expect(memory.sessions.size).toBe(0);
  });

  it('requires a session', async () => {
    const { app } = testApp();
    const response = await app.request('/api/v1/account', write({}, 'DELETE'));
    expect(response.status).toBe(401);
  });
});

describe('development sign-in', () => {
  it('exists only when enabled', async () => {
    expect((await testApp().app.request('/api/v1/auth/dev')).status).toBe(404);
    const { app } = testApp({ devLogin: true, publicUrl: 'http://localhost:5173' });
    const response = await app.request('/api/v1/auth/dev?orcid=0000-0000-0000-0001&returnTo=/x');
    expect(response.headers.get('location')).toBe('/x');
    expect(cookiesFrom(response)['pt_session']).toBeTruthy();
  });
});

describe('ORCID client', () => {
  const client = (fetch: typeof globalThis.fetch) =>
    createOrcidClient({
      baseUrl: 'https://sandbox.orcid.org/',
      clientId: 'APP-TEST',
      clientSecret: 'secret',
      redirectUri: `${PUBLIC_URL}/api/v1/auth/orcid/callback`,
      fetch,
    });

  it('builds the authorize URL with the /authenticate scope', () => {
    const url = new URL(client(fetch).authorizeUrl('s1'));
    expect(url.origin + url.pathname).toBe('https://sandbox.orcid.org/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'APP-TEST',
      response_type: 'code',
      scope: '/authenticate',
      redirect_uri: `${PUBLIC_URL}/api/v1/auth/orcid/callback`,
      state: 's1',
    });
  });

  it('exchanges the code for the iD and name', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            access_token: 'ignored',
            token_type: 'bearer',
            scope: '/authenticate',
            name: '  Ada Example ',
            orcid: '0000-0002-1825-0097',
          }),
        ),
    );
    expect(await client(fetchMock).exchangeCode('abc')).toEqual({
      orcid: '0000-0002-1825-0097',
      name: 'Ada Example',
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://sandbox.orcid.org/oauth/token');
    expect(String(init.body)).toContain('grant_type=authorization_code');
    expect(String(init.body)).toContain('code=abc');
  });

  it('treats an empty name as unknown and rejects bad answers', async () => {
    const answer = (body: unknown, status = 200) =>
      client(vi.fn(async () => new Response(JSON.stringify(body), { status })));
    expect(await answer({ orcid: '0000-0002-1825-009X', name: '' }).exchangeCode('c')).toEqual({
      orcid: '0000-0002-1825-009X',
      name: null,
    });
    await expect(answer({ orcid: 'nope' }).exchangeCode('c')).rejects.toThrow();
    await expect(answer({ error: 'invalid_grant' }, 400).exchangeCode('c')).rejects.toThrow(/400/);
  });
});
