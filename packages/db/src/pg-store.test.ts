import { createManuscript, trackSubmission } from '@papertrack/domain';
import { describeStoreContract } from '@papertrack/domain/store-contract';
import { createTestContext } from '@papertrack/domain/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthStore } from './auth-store.ts';
import { connectDatabase, type DatabaseHandle } from './client.ts';
import { createPgStore } from './pg-store.ts';
import { schema } from './index.ts';
import {
  createTestDatabase,
  testSealer,
  testServerUrl,
  testVault,
  type TestDatabase,
} from './testing.ts';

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
      const store = createPgStore(handle.db, await newUser(), { vault: testVault, ctx });
      return {
        store,
        other: async () => createPgStore(handle.db, await newUser(), { vault: testVault, ctx }),
        close: async () => {},
      };
    });
  });

  it('keeps users apart even with the same ids', async () => {
    const ctx = createTestContext();
    const alice = createPgStore(handle.db, await newUser(), { vault: testVault, ctx });
    const bob = createPgStore(handle.db, await newUser(), {
      vault: testVault,
      ctx: createTestContext(),
    });
    const manuscript = createManuscript({ title: 'Alice only' }, ctx);
    await alice.manuscripts.put(manuscript);

    expect(await bob.manuscripts.get(manuscript.id)).toBeUndefined();
    expect(await bob.manuscripts.list()).toEqual([]);
    // Bob can use the same id without touching Alice's manuscript.
    await bob.manuscripts.put({ ...manuscript, title: 'Bob' });
    await bob.manuscripts.delete(manuscript.id);
    expect(await alice.manuscripts.get(manuscript.id)).toEqual(manuscript);
  });

  describe('tracking links', () => {
    const LINK = 'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000000';
    const REDACTED = 'https://track.authorhub.elsevier.com/';

    async function setup() {
      const ctx = createTestContext();
      const userId = await newUser();
      const api = createPgStore(handle.db, userId, { vault: testSealer, ctx });
      const worker = createPgStore(handle.db, userId, { vault: testVault, ctx });
      const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK }, ctx);
      await api.submissions.putTracked(tracked);
      const storedRow = async (id: string) =>
        (
          await handle.db
            .select()
            .from(schema.submissions)
            .where(and(eq(schema.submissions.userId, userId), eq(schema.submissions.id, id)))
        )[0];
      return { api, worker, submission: tracked.submission, storedRow };
    }

    it('are stored sealed: never in clear', async () => {
      const { submission, storedRow } = await setup();
      const row = await storedRow(submission.id);
      expect(row?.trackingUrlSealed).toMatch(/^pt1\./);
      expect(JSON.stringify(row)).not.toContain('00000000-0000-4000-8000-000000000000');
      expect(row?.trackingUrlHost).toBe('track.authorhub.elsevier.com');
    });

    it('the api sees them redacted; the worker in clear', async () => {
      const { api, worker, submission } = await setup();
      expect((await api.submissions.get(submission.id))?.trackingUrl).toBe(REDACTED);
      expect((await worker.submissions.get(submission.id))?.trackingUrl).toBe(LINK);
      const exported = await api.exportData();
      expect(JSON.stringify(exported)).not.toContain('00000000-0000-4000-8000-000000000000');
    });

    it('saving the redacted or the same link keeps the sealed one', async () => {
      const { api, worker, submission, storedRow } = await setup();
      const before = (await storedRow(submission.id))?.trackingUrlSealed;
      const seen = await api.submissions.get(submission.id);
      if (!seen) throw new Error('missing');
      await api.submissions.put({ ...seen, journalName: 'Edited' });
      const fromWorker = await worker.submissions.get(submission.id);
      if (!fromWorker) throw new Error('missing');
      await worker.submissions.put({ ...fromWorker, journalName: 'Again' });
      expect((await storedRow(submission.id))?.trackingUrlSealed).toBe(before);
      expect((await worker.submissions.get(submission.id))?.trackingUrl).toBe(LINK);
    });

    it('a new link replaces it; null removes it', async () => {
      const { api, worker, submission, storedRow } = await setup();
      const other = LINK.replace('00000000-0000-4000', '11111111-1111-4111');
      await api.submissions.put({ ...submission, trackingUrl: other });
      expect((await worker.submissions.get(submission.id))?.trackingUrl).toBe(other);
      await api.submissions.put({ ...submission, trackingUrl: null });
      const row = await storedRow(submission.id);
      expect(row?.trackingUrlSealed).toBeNull();
      expect(row?.trackingUrlHost).toBeNull();
    });

    it('survive importing an export of the same account', async () => {
      const { api, worker, submission } = await setup();
      const exported = await api.exportData();
      await api.importData(exported.data);
      expect((await worker.submissions.get(submission.id))?.trackingUrl).toBe(LINK);
    });

    it('a sealed link cannot be read as another user’s', async () => {
      const { submission, storedRow } = await setup();
      const row = await storedRow(submission.id);
      const sealed = row?.trackingUrlSealed ?? '';
      const otherUser = await newUser();
      expect(() =>
        testVault.open(sealed, {
          purpose: 'tracking-url',
          userId: otherUser,
          recordId: submission.id,
        }),
      ).toThrow();
    });
  });
});
