import { createManuscript, createSubmission, trackSubmission } from '@papertrack/domain';
import { createLocalStore } from '@papertrack/storage-local';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localStore, store } from '../data/store.ts';
import { renderApp } from './render-app.tsx';

const ada = { orcid: '0000-0002-1825-0097', displayName: 'Ada Example' };
let servers = 0;

/** A signed-in fake server; the account's data lives in a separate store. */
function stubAccountServer() {
  const account = createLocalStore({ databaseName: `account-${++servers}` });
  const calls: string[] = [];
  const portalAccounts: Record<string, unknown>[] = [];
  const sentPasswords: unknown[] = [];
  const ok = () => new Response(null, { status: 204 });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://papertrack.example');
      const method = init?.method ?? 'GET';
      const route = `${method} ${url.pathname}`;
      calls.push(route);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      const param = (name: string) => url.searchParams.get(name);
      const [, , , , kind, id] = url.pathname.split('/');
      if (url.pathname.startsWith('/api/v1/portal-accounts')) {
        const accountId = url.pathname.split('/')[4];
        if (route === 'GET /api/v1/portal-accounts') return Response.json(portalAccounts);
        if (route === 'POST /api/v1/portal-accounts') {
          sentPasswords.push(body.password);
          const created = {
            id: `00000000-0000-4000-8000-00000000000${portalAccounts.length + 1}`,
            portalId: body.portalId,
            siteUrl: body.siteUrl,
            label: body.label,
            usernameHint: `${String(body.username).slice(0, 1)}•••`,
            status: 'pending',
            attentionReason: null,
            statusMessage: null,
            lastVerifiedAt: null,
            createdAt: '2026-10-05T10:00:00.000Z',
            updatedAt: '2026-10-05T10:00:00.000Z',
            canTest: false,
          };
          portalAccounts.push(created);
          return Response.json(created, { status: 201 });
        }
        const index = portalAccounts.findIndex((a) => a.id === accountId);
        if (method === 'PATCH' && index >= 0) {
          sentPasswords.push(body.credentials?.password);
          return Response.json(portalAccounts[index]);
        }
        if (method === 'DELETE' && index >= 0) {
          portalAccounts.splice(index, 1);
          return ok();
        }
      }
      if (url.pathname.endsWith('/check')) {
        if (method === 'POST') {
          return Response.json(
            { error: { code: 'too_soon', retryAt: '2026-10-05T10:10:00.000Z' } },
            { status: 429 },
          );
        }
        return Response.json({
          supported: true,
          lastCheckedAt: '2026-10-05T10:00:00.000Z',
          lastSuccessAt: '2026-10-05T10:00:00.000Z',
          nextCheckAt: '2026-10-05T16:00:00.000Z',
          error: null,
        });
      }
      if (route === 'GET /api/v1/session') {
        return Response.json({ user: ada, signIn: { orcid: true, dev: false } });
      }
      if (route === 'PUT /api/v1/data') return Response.json(await account.importData(body));
      if (route === 'POST /api/v1/data/tracked') {
        await account.submissions.putTracked(body);
        return ok();
      }
      if (route === 'POST /api/v1/data/events')
        return Response.json(await account.events.append(body));
      if (method === 'GET' && kind === 'manuscripts') {
        return Response.json(
          id ? await account.manuscripts.get(id) : await account.manuscripts.list(),
        );
      }
      if (method === 'PUT' && kind === 'submissions' && id) {
        await account.submissions.put(body);
        return ok();
      }
      if (method === 'GET' && kind === 'submissions') {
        if (id) return Response.json(await account.submissions.get(id));
        const manuscriptId = param('manuscriptId');
        return Response.json(
          manuscriptId
            ? await account.submissions.listByManuscript(manuscriptId)
            : await account.submissions.list(),
        );
      }
      if (method === 'GET' && kind === 'events') {
        const submissionId = param('submissionId');
        return Response.json(
          submissionId
            ? await account.events.listBySubmission(submissionId)
            : await account.events.list(),
        );
      }
      if (method === 'GET' && kind === 'snapshots') {
        const submissionId = param('submissionId');
        return Response.json(
          submissionId
            ? await account.snapshots.listBySubmission(submissionId)
            : await account.snapshots.list(),
        );
      }
      return Response.json({ error: { code: 'not_found', message: route } }, { status: 404 });
    }),
  );
  return { account, calls, portalAccounts, sentPasswords };
}

beforeEach(async () => {
  store.setMode('local');
  await localStore.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  store.setMode('local');
});

describe('signed in', () => {
  it('keeps new submissions in the account, not in this browser', async () => {
    const { account, calls } = stubAccountServer();
    const { user } = renderApp('/track');

    await user.click(await screen.findByRole('radio', { name: /MDPI/ }));
    await user.type(screen.getByRole('textbox', { name: /^Journal/ }), 'Example Journal');
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));

    await screen.findByRole('heading', { level: 1, name: 'Example Journal' });
    expect(calls).toContain('POST /api/v1/data/tracked');
    expect(await account.submissions.list()).toHaveLength(1);
    expect(await localStore.submissions.list()).toEqual([]);
  });

  it('moves the data saved in this browser into the account', async () => {
    const manuscript = createManuscript({ title: 'Written before signing in' });
    await localStore.manuscripts.put(manuscript);
    await localStore.submissions.put(createSubmission(manuscript.id, { journalName: 'J' }));
    const { account } = stubAccountServer();
    const { user } = renderApp('/account');

    expect(
      await screen.findByText(/This browser has 1 manuscript and 1 submission/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move to my account' }));

    expect(await screen.findByText(/Done: your account now has/)).toBeInTheDocument();
    expect((await account.manuscripts.list()).map((m) => m.title)).toEqual([
      'Written before signing in',
    ]);

    await user.click(screen.getByRole('button', { name: 'Delete the copy in this browser' }));
    await waitFor(async () => expect(await localStore.manuscripts.list()).toEqual([]));
  });

  it('leaves Elsevier checks to the server', async () => {
    const { account, calls } = stubAccountServer();
    const tracked = trackSubmission({
      publisherId: 'elsevier',
      trackingUrl:
        'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-0000005ec4e7',
    });
    await account.submissions.putTracked(tracked);
    const { user } = renderApp(`/submissions/${tracked.submission.id}`);

    expect(
      await screen.findByText('PaperTrack checks every 6 hours, even when the app is closed.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Next check/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText(/Checked a moment ago/)).toBeInTheDocument();
    // The browser never called Elsevier itself.
    expect(calls.every((call) => call.includes(' /api/'))).toBe(true);
  });

  it('connects, updates and disconnects a portal account', async () => {
    const { portalAccounts, sentPasswords } = stubAccountServer();
    const { user } = renderApp('/account');

    await user.click(await screen.findByRole('button', { name: 'Connect a portal account' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /Portal/ }), 'springer-nature');
    await user.type(screen.getByRole('textbox', { name: /Username/ }), 'ada@uni.example');
    await user.type(screen.getByLabelText(/^Password/), 'first-password');
    await user.click(screen.getByRole('button', { name: 'Connect' }));

    expect(await screen.findByText('Not verified yet')).toBeInTheDocument();
    expect(screen.getByText(/cannot sign in to Springer Nature \(SNAPP\) yet/)).toBeInTheDocument();
    expect(sentPasswords).toEqual(['first-password']);
    // The password is never shown back.
    expect(document.body.textContent).not.toContain('first-password');

    await user.click(screen.getByRole('button', { name: 'Change username or password' }));
    await user.type(screen.getByRole('textbox', { name: /Username/ }), 'ada@uni.example');
    await user.type(screen.getByLabelText(/^Password/), 'second-password');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sentPasswords).toEqual(['first-password', 'second-password']));

    await user.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disconnect' }),
    );
    await waitFor(() => expect(portalAccounts).toEqual([]));
  });

  it('keeps a sealed tracking link when the submission is edited', async () => {
    const { account } = stubAccountServer();
    const tracked = trackSubmission({
      publisherId: 'elsevier',
      trackingUrl:
        'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-0000005ec4e7',
    });
    // What the server shows: the link redacted to its site.
    await account.submissions.putTracked({
      ...tracked,
      submission: { ...tracked.submission, trackingUrl: 'https://track.authorhub.elsevier.com/' },
    });
    const { user } = renderApp(`/submissions/${tracked.submission.id}/edit`);

    expect(await screen.findByText(/is saved, sealed/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Tracking link/ })).toHaveValue('');
    await user.type(screen.getByRole('textbox', { name: /^Journal/ }), 'Edited journal');
    await user.click(screen.getByRole('button', { name: /Save/ }));

    await waitFor(async () =>
      expect((await account.submissions.get(tracked.submission.id))?.journalName).toBe(
        'Edited journal',
      ),
    );
    expect((await account.submissions.get(tracked.submission.id))?.trackingUrl).toBe(
      'https://track.authorhub.elsevier.com/',
    );
  });
});
