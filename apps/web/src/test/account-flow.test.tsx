import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from './render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ada = { orcid: '0000-0002-1825-0097', displayName: 'Ada Example' };

/** A fake PaperTrack server answering the session endpoints. */
function stubServer(initialUser: typeof ada | null, signIn = { orcid: true, dev: false }) {
  let user = initialUser;
  const calls: string[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url}`);
    if (url === '/api/v1/session') return Response.json({ user, signIn });
    if (url === '/api/v1/auth/logout' || url === '/api/v1/account') {
      user = null;
      return new Response(null, { status: 204 });
    }
    return new Response('not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  return { calls };
}

describe('account', () => {
  it('offers ORCID sign-in, returning to the current page', async () => {
    stubServer(null);
    renderApp('/manuscripts');
    const link = await screen.findByRole('link', { name: 'Sign in' });
    expect(link).toHaveAttribute('href', '/api/v1/auth/orcid/start?returnTo=%2Fmanuscripts');
  });

  it('shows the signed-in user and signs out', async () => {
    const { calls } = stubServer(ada);
    const { user } = renderApp('/account');

    expect(await screen.findByText('Ada Example', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /orcid\.org\/0000-0002-1825-0097/ })).toHaveAttribute(
      'href',
      'https://orcid.org/0000-0002-1825-0097',
    );

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('link', { name: /Sign in with ORCID/ })).toBeInTheDocument();
    expect(calls).toContain('POST /api/v1/auth/logout');
  });

  it('deletes the account after confirmation', async () => {
    const { calls } = stubServer(ada);
    const { user } = renderApp('/account');

    await user.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));

    await waitFor(() => expect(calls).toContain('DELETE /api/v1/account'));
    expect(await screen.findByRole('link', { name: /Sign in with ORCID/ })).toBeInTheDocument();
  });

  it('explains sign-in errors', async () => {
    stubServer(null);
    renderApp('/account?signin=denied');
    expect(await screen.findByRole('alert')).toHaveTextContent('You cancelled the sign-in');
  });

  it('hides accounts when no server answers (browser-only deployment)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
      ),
    );
    renderApp('/account');
    expect(await screen.findByText(/Accounts need the PaperTrack server/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});
