import { createManuscript } from '@papertrack/domain';
import { describeStoreContract } from '@papertrack/domain/store-contract';
import { createTestContext } from '@papertrack/domain/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthStore } from './auth-store.ts';
import { connectDatabase, type DatabaseHandle } from './client.ts';
import { createPgStore } from './pg-store.ts';
import { createTestDatabase, testServerUrl, type TestDatabase } from './testing.ts';

describe.skipIf(!testServerUrl)('PostgreSQL store', () => {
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

  /** A new user for every store: tests never see each other's data. */
  async function newUser() {
    const orcid = `0000-0000-${String(Math.floor(++users / 10000)).padStart(4, '0')}-${String(users % 10000).padStart(4, '0')}`;
    return (await createAuthStore(handle.db).signIn({ orcid, displayName: null })).id;
  }

  describe('store contract', () => {
    describeStoreContract(async (ctx) => {
      const store = createPgStore(handle.db, await newUser(), ctx);
      return {
        store,
        other: async () => createPgStore(handle.db, await newUser(), ctx),
        close: async () => {},
      };
    });
  });

  it('keeps users apart even with the same ids', async () => {
    const ctx = createTestContext();
    const alice = createPgStore(handle.db, await newUser(), ctx);
    const bob = createPgStore(handle.db, await newUser(), createTestContext());
    const manuscript = createManuscript({ title: 'Alice only' }, ctx);
    await alice.manuscripts.put(manuscript);

    expect(await bob.manuscripts.get(manuscript.id)).toBeUndefined();
    expect(await bob.manuscripts.list()).toEqual([]);
    // Bob can use the same id without touching Alice's manuscript.
    await bob.manuscripts.put({ ...manuscript, title: 'Bob' });
    await bob.manuscripts.delete(manuscript.id);
    expect(await alice.manuscripts.get(manuscript.id)).toEqual(manuscript);
  });
});
