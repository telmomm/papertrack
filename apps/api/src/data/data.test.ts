import {
  createAuthStore,
  createPgStore,
  connectDatabase,
  type DatabaseHandle,
} from '@papertrack/db';
import { createTestDatabase, testServerUrl, type TestDatabase } from '@papertrack/db/testing';
import { createManuscript, type DomainContext } from '@papertrack/domain';
import { describeStoreContract } from '@papertrack/domain/store-contract';
import { createTestContext } from '@papertrack/domain/testing';
import { createRemoteStore } from '@papertrack/storage-remote';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { hashToken, newToken } from '../auth/tokens.ts';
import { fakeOrcid, PUBLIC_URL, testApp } from '../test/fakes.ts';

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

  /** A signed-in user with their own remote store. */
  async function remoteUser(ctx: DomainContext) {
    const auth = createAuthStore(handle.db);
    const app = createApp({
      version: 'test',
      pingDatabase: async () => true,
      storeFor: (userId) => createPgStore(handle.db, userId, ctx),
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
    return createRemoteStore({
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set('cookie', `__Host-pt_session=${token}`);
        headers.set('origin', PUBLIC_URL);
        return app.request(String(input), { ...init, headers });
      },
    });
  }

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
});
