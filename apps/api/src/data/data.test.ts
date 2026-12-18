import {
  createAuthStore,
  createChecksStore,
  createPgStore,
  connectDatabase,
  type DatabaseHandle,
} from '@papertrack/db';
import {
  createTestDatabase,
  testSealer,
  testServerUrl,
  type TestDatabase,
} from '@papertrack/db/testing';
import { createManuscript, type DomainContext, trackSubmission } from '@papertrack/domain';
import { describeStoreContract } from '@papertrack/domain/store-contract';
import { createTestContext } from '@papertrack/domain/testing';
import { createRemoteStore } from '@papertrack/storage-remote';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { hashToken, newToken } from '../auth/tokens.ts';
import { fakeOrcid, fakePortals, fakeTracking, PUBLIC_URL, testApp } from '../test/fakes.ts';

describe('data routes', () => {
  it('require a session', async () => {
    const { app } = testApp();
    for (const [method, path] of [
      ['GET', '/api/v1/data/manuscripts'],
      ['GET', '/api/v1/data/export'],
      ['DELETE', '/api/v1/data'],
    ] as const) {
      const response = await app.request(path, { method, headers: { origin: PUBLIC_URL } });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });
});

/**
 * The web app's remote store, through the real HTTP API, against PostgreSQL:
 * it must behave exactly like the local store.
 */
describe.skipIf(!testServerUrl)('remote store through the API', () => {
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

  /** A signed-in user: their remote store, and raw requests to the API. */
  async function signedIn(ctx: DomainContext) {
    const auth = createAuthStore(handle.db);
    const checks = createChecksStore(handle.db);
    const fake = fakeTracking();
    const app = createApp({
      version: 'test',
      pingDatabase: async () => true,
      storeFor: (userId) => createPgStore(handle.db, userId, { vault: testSealer, ctx }),
      tracking: { ...fake.tracking, getCheck: (u, s) => checks.get(u, s) },
      portals: fakePortals().portals,
      auth: { store: auth, orcid: fakeOrcid().client, publicUrl: PUBLIC_URL, sessionDays: 30 },
    });
    users += 1;
    const user = await auth.signIn({
      orcid: `0000-0001-0000-${String(users).padStart(4, '0')}`,
      displayName: null,
    });
    const token = newToken();
    await auth.createSession({
      id: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const request = async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set('cookie', `__Host-pt_session=${token}`);
      headers.set('origin', PUBLIC_URL);
      return app.request(String(input), { ...init, headers });
    };
    return {
      userId: user.id,
      store: createRemoteStore({ fetch: request }),
      request,
      checks,
      queued: fake.queued,
    };
  }

  const remoteUser = async (ctx: DomainContext) => (await signedIn(ctx)).store;

  describe('store contract', () => {
    describeStoreContract(async (ctx) => ({
      store: await remoteUser(ctx),
      other: () => remoteUser(ctx),
      close: async () => {},
    }));
  });

  it('does not show one user the data of another', async () => {
    const ctx = createTestContext();
    const alice = await remoteUser(ctx);
    const bob = await remoteUser(ctx);
    const manuscript = createManuscript({ title: 'Private' }, ctx);
    await alice.manuscripts.put(manuscript);

    expect(await bob.manuscripts.get(manuscript.id)).toBeUndefined();
    expect((await bob.exportData()).data.manuscripts).toEqual([]);
    await bob.clear();
    expect(await alice.manuscripts.get(manuscript.id)).toEqual(manuscript);
  });

  describe('automatic checks', () => {
    const LINK = 'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-0000005ec4e7';

    it('shows tracking links only redacted: the api cannot read them', async () => {
      const user = await signedIn(createTestContext());
      const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK });
      await user.store.submissions.putTracked(tracked);
      const seen = await user.store.submissions.get(tracked.submission.id);
      expect(seen?.trackingUrl).toBe('https://track.authorhub.elsevier.com/');
      const exported = await (await user.request('/api/v1/data/export')).text();
      expect(exported).not.toContain('0000005ec4e7');
      // Saving it back (e.g. after editing the journal) keeps the link working.
      if (!seen) throw new Error('missing');
      await user.store.submissions.put({ ...seen, journalName: 'Edited' });
      const state = await user.request(`/api/v1/data/submissions/${seen.id}/check`);
      expect(await state.json()).toMatchObject({ supported: true });
    });

    it('reports the state and queues "check now" at most every 10 minutes', async () => {
      const user = await signedIn(createTestContext());
      const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK });
      await user.store.submissions.putTracked(tracked);
      const path = `/api/v1/data/submissions/${tracked.submission.id}/check`;

      const before = await user.request(path);
      expect(await before.json()).toEqual({
        supported: true,
        lastCheckedAt: null,
        lastSuccessAt: null,
        nextCheckAt: null,
        error: null,
      });

      const queued = await user.request(path, { method: 'POST' });
      expect(queued.status).toBe(202);
      expect(user.queued).toEqual([{ userId: user.userId, submissionId: tracked.submission.id }]);

      const checkedAt = new Date().toISOString();
      await user.checks.save(user.userId, tracked.submission.id, {
        lastCheckedAt: checkedAt,
        lastSuccessAt: null,
        lastErrorCode: 'not_found',
        lastErrorMessage: 'Elsevier does not recognise this link.',
        failures: 1,
        nextCheckAt: checkedAt,
      });
      const tooSoon = await user.request(path, { method: 'POST' });
      expect(tooSoon.status).toBe(429);
      expect(user.queued).toHaveLength(1);
      expect(await (await user.request(path)).json()).toMatchObject({
        lastCheckedAt: checkedAt,
        error: { code: 'not_found', message: 'Elsevier does not recognise this link.' },
      });
    });

    it('refuses submissions without a supported link', async () => {
      const user = await signedIn(createTestContext());
      const tracked = trackSubmission({ publisherId: 'mdpi', journalName: 'J' });
      await user.store.submissions.putTracked(tracked);
      const path = `/api/v1/data/submissions/${tracked.submission.id}/check`;
      expect(await (await user.request(path)).json()).toMatchObject({ supported: false });
      expect((await user.request(path, { method: 'POST' })).status).toBe(409);
      expect((await user.request('/api/v1/data/submissions/missing/check')).status).toBe(404);
    });
  });
});
