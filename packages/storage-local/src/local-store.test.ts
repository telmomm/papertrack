import { createManuscript, createSubmission } from '@papertrack/domain';
import { describeStoreContract } from '@papertrack/domain/store-contract';
import { createTestContext } from '@papertrack/domain/testing';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, SCHEMA_VERSION } from './database.ts';
import { createLocalStore, type LocalStore } from './local-store.ts';

let databaseCounter = 0;
const nextName = () => `papertrack-test-${++databaseCounter}`;

describe('store contract (IndexedDB)', () => {
  describeStoreContract(async (ctx) => {
    const first = nextName();
    const names = [first];
    const store = createLocalStore({ databaseName: first, context: ctx });
    const stores = [store];
    return {
      store,
      async other() {
        const name = nextName();
        names.push(name);
        const other = createLocalStore({ databaseName: name, context: ctx });
        stores.push(other);
        return other;
      },
      async close() {
        for (const store of stores) store.close();
        for (const name of names) await indexedDB.deleteDatabase(name);
      },
    };
  });
});

let databaseName: string;
let store: LocalStore;
let ctx: ReturnType<typeof createTestContext>;

beforeEach(() => {
  databaseName = nextName();
  ctx = createTestContext();
  store = createLocalStore({ databaseName, context: ctx });
});

afterEach(async () => {
  store.close();
  await indexedDB.deleteDatabase(databaseName);
});

describe('database schema', () => {
  it('opens at the latest schema version', async () => {
    await store.database.open();
    expect(store.database.verno).toBe(SCHEMA_VERSION);
  });
});

describe('migrations', () => {
  it('upgrades version 1 submissions, adding an empty tracking link', async () => {
    const v1 = new Dexie(databaseName);
    v1.version(1).stores(MIGRATIONS[0]!.stores);
    const manuscript = createManuscript({ title: 'Old' }, ctx);
    const { trackingUrl: _omit, ...oldSubmission } = createSubmission(
      manuscript.id,
      { journalName: 'J' },
      ctx,
    );
    await v1.table('manuscripts').put(manuscript);
    await v1.table('submissions').put(oldSubmission);
    v1.close();

    const [submission] = await store.submissions.list();
    expect(submission).toEqual({ ...oldSubmission, trackingUrl: null });
  });
});

describe('persistence', () => {
  it('keeps data after the database is closed and reopened', async () => {
    const manuscript = createManuscript({ title: 'Kept' }, ctx);
    await store.manuscripts.put(manuscript);
    await store.submissions.put(createSubmission(manuscript.id, { journalName: 'J' }, ctx));
    store.close();

    store = createLocalStore({ databaseName, context: ctx });
    expect(await store.manuscripts.get(manuscript.id)).toEqual(manuscript);
    expect(await store.submissions.list()).toHaveLength(1);
  });
});
