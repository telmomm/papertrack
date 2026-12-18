import {
  connectDatabase,
  createAuthStore,
  createPortalAccountsStore,
  type DatabaseHandle,
} from '@papertrack/db';
import {
  createTestDatabase,
  testServerUrl,
  testVault,
  type TestDatabase,
} from '@papertrack/db/testing';
import type { PortalAccountView } from '@papertrack/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { hashToken, newToken } from '../auth/tokens.ts';
import { fakeOrcid, fakePortals, fakeTracking, PUBLIC_URL, testApp } from '../test/fakes.ts';

const PASSWORD = 'not-a-real-password-42';

describe('portal account routes', () => {
  it('require a session', async () => {
    const { app } = testApp();
    const response = await app.request('/api/v1/portal-accounts', {
      headers: { origin: PUBLIC_URL },
    });
    expect(response.status).toBe(401);
  });
});

describe.skipIf(!testServerUrl)('portal accounts through the API', () => {
  let database: TestDatabase;
  let handle: DatabaseHandle;
  let users = 0;

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: true });
    handle = connectDatabase(database.url);
  });

  afterAll(async () => {
    await handle.close();
    await database.drop();
  });

  async function signedIn(now = () => new Date(), signInAvailable = (_: string) => false) {
    const auth = createAuthStore(handle.db);
    const accounts = createPortalAccountsStore(handle.db);
    const fake = fakePortals(accounts);
    const app = createApp({
      version: 'test',
      pingDatabase: async () => true,
      storeFor: () => {
        throw new Error('unused');
      },
      tracking: fakeTracking().tracking,
      portals: { ...fake.portals, now, signInAvailable },
      auth: { store: auth, orcid: fakeOrcid().client, publicUrl: PUBLIC_URL, sessionDays: 30 },
    });
    users += 1;
    const user = await auth.signIn({
      orcid: `0000-0006-0000-${String(users).padStart(4, '0')}`,
      displayName: null,
    });
    const token = newToken();
    await auth.createSession({
      id: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const request = (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('cookie', `__Host-pt_session=${token}`);
      headers.set('origin', PUBLIC_URL);
      headers.set('content-type', 'application/json');
      return app.request(`/api/v1/portal-accounts${path}`, { ...init, headers });
    };
    return { userId: user.id, request, accounts, queued: fake.queued, auth };
  }

  const connect = (request: Awaited<ReturnType<typeof signedIn>>['request'], body: object) =>
    request('', { method: 'POST', body: JSON.stringify(body) });

  it('connects an account: credentials sealed, never returned', async () => {
    const { userId, request, accounts } = await signedIn();
    const response = await connect(request, {
      portalId: 'springer-nature',
      username: 'ada@uni.example',
      password: PASSWORD,
      label: 'Lab account',
    });
    expect(response.status).toBe(201);
    const text = await response.text();
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('ada@uni.example');
    const account = JSON.parse(text) as PortalAccountView;
    expect(account).toMatchObject({
      portalId: 'springer-nature',
      usernameHint: 'a•••@uni.example',
      status: 'pending',
      label: 'Lab account',
      canTest: false,
    });

    const listed = await (await request('')).text();
    expect(listed).not.toContain(PASSWORD);

    // Only the vault's private key (the worker) opens the credentials.
    const secrets = await accounts.secrets(userId, account.id);
    expect(secrets?.credentialsSealed).not.toContain(PASSWORD);
    expect(
      JSON.parse(
        testVault.open(secrets?.credentialsSealed ?? '', {
          purpose: 'portal-credentials',
          userId,
          recordId: account.id,
        }),
      ),
    ).toEqual({ username: 'ada@uni.example', password: PASSWORD });
  });

  it('validates the portal and its site', async () => {
    const { request } = await signedIn();
    const missingSite = await connect(request, {
      portalId: 'scholarone',
      username: 'a',
      password: 'b',
    });
    expect(missingSite.status).toBe(400);
    expect(await missingSite.json()).toMatchObject({
      error: { fieldErrors: { siteUrl: expect.stringContaining('manuscriptcentral.com') } },
    });
    const ok = await connect(request, {
      portalId: 'scholarone',
      siteUrl: 'https://mc.manuscriptcentral.com/journal-x/',
      username: 'a',
      password: 'b',
    });
    expect(((await ok.json()) as PortalAccountView).siteUrl).toBe(
      'https://mc.manuscriptcentral.com/journal-x',
    );
    const unknown = await connect(request, { portalId: 'nope', username: 'a', password: 'b' });
    expect(unknown.status).toBe(400);
    const noPassword = await connect(request, { portalId: 'springer-nature', username: 'a' });
    expect(await noPassword.json()).toMatchObject({
      error: { fieldErrors: { password: expect.any(String) } },
    });
  });

  it('updates the label and replaces the credentials', async () => {
    const { userId, request, accounts } = await signedIn();
    const created = (await (
      await connect(request, {
        portalId: 'springer-nature',
        username: 'a@x.example',
        password: 'one',
      })
    ).json()) as PortalAccountView;
    const before = await accounts.secrets(userId, created.id);

    const renamed = await request(`/${created.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ label: 'Renamed' }),
    });
    expect(await renamed.json()).toMatchObject({ label: 'Renamed' });
    expect(await accounts.secrets(userId, created.id)).toEqual(before);

    const replaced = await request(`/${created.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ credentials: { username: 'b@x.example', password: 'two' } }),
    });
    expect(await replaced.json()).toMatchObject({
      usernameHint: 'b•••@x.example',
      status: 'pending',
    });
    expect((await accounts.secrets(userId, created.id))?.credentialsSealed).not.toBe(
      before?.credentialsSealed,
    );

    const half = await request(`/${created.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ password: 'three' }),
    });
    expect(half.status).toBe(400);
  });

  it('deletes an account and its secrets; other users cannot touch it', async () => {
    const alice = await signedIn();
    const bob = await signedIn();
    const created = (await (
      await connect(alice.request, { portalId: 'springer-nature', username: 'a', password: 'b' })
    ).json()) as PortalAccountView;

    expect((await bob.request(`/${created.id}`, { method: 'DELETE' })).status).toBe(404);
    expect(
      (
        await bob.request(`/${created.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ label: 'x' }),
        })
      ).status,
    ).toBe(404);
    expect((await alice.request(`/${created.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await alice.accounts.secrets(alice.userId, created.id)).toBeNull();
    expect((await alice.request('/not-a-uuid', { method: 'DELETE' })).status).toBe(404);
  });

  it('deleting the user account deletes the portal accounts', async () => {
    const { userId, request, accounts, auth } = await signedIn();
    const created = (await (
      await connect(request, { portalId: 'springer-nature', username: 'a', password: 'b' })
    ).json()) as PortalAccountView;
    await auth.deleteUser(userId);
    expect(await accounts.secrets(userId, created.id)).toBeNull();
  });

  it('refuses to test portals PaperTrack cannot sign in to yet', async () => {
    const { request, queued } = await signedIn();
    const created = (await (
      await connect(request, { portalId: 'springer-nature', username: 'a', password: 'b' })
    ).json()) as PortalAccountView;
    const response = await request(`/${created.id}/test`, { method: 'POST' });
    expect(response.status).toBe(409);
    expect(queued).toEqual([]);
  });

  it('tests sign-in when available: once a minute at most', async () => {
    let clock = new Date('2026-12-01T10:00:00.000Z');
    const { userId, request, queued } = await signedIn(
      () => clock,
      () => true,
    );
    const created = (await (
      await connect(request, { portalId: 'springer-nature', username: 'a', password: 'b' })
    ).json()) as PortalAccountView;
    // Connecting starts a first test.
    expect(created.canTest).toBe(true);
    expect(queued).toEqual([{ userId, accountId: created.id }]);

    const tooSoon = await request(`/${created.id}/test`, { method: 'POST' });
    expect(tooSoon.status).toBe(429);
    expect(await tooSoon.json()).toMatchObject({
      error: { code: 'too_soon', retryAt: '2026-12-01T10:01:00.000Z' },
    });

    clock = new Date('2026-12-01T10:01:00.000Z');
    expect((await request(`/${created.id}/test`, { method: 'POST' })).status).toBe(202);
    expect(queued).toHaveLength(2);
  });
});
