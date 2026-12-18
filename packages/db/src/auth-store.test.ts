import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthStore, type AuthStore } from './auth-store.ts';
import { connectDatabase, type DatabaseHandle } from './client.ts';
import { createTestDatabase, testServerUrl, type TestDatabase } from './testing.ts';

describe.skipIf(!testServerUrl)('auth store', () => {
  let database: TestDatabase;
  let handle: DatabaseHandle;
  let store: AuthStore;

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: true });
    handle = connectDatabase(database.url);
    store = createAuthStore(handle.db);
  });

  afterAll(async () => {
    await handle.close();
    await database.drop();
  });

  const inOneDay = () => new Date(Date.now() + 86_400_000);

  it('creates the user once and keeps the name when ORCID sends none', async () => {
    const first = await store.signIn({ orcid: '0000-0000-0000-0001', displayName: 'Ada Example' });
    const again = await store.signIn({ orcid: '0000-0000-0000-0001', displayName: null });
    expect(again).toEqual(first);
    expect(again.displayName).toBe('Ada Example');
  });

  it('finds live sessions only', async () => {
    const user = await store.signIn({ orcid: '0000-0000-0000-0002', displayName: null });
    await store.createSession({ id: 'live', userId: user.id, expiresAt: inOneDay() });
    await store.createSession({
      id: 'old',
      userId: user.id,
      expiresAt: new Date(Date.now() - 1000),
    });

    expect((await store.findSession('live'))?.user).toEqual(user);
    expect(await store.findSession('old')).toBeNull();
    expect(await store.findSession('missing')).toBeNull();

    expect(await store.deleteExpiredSessions()).toBe(1);
    await store.deleteSession('live');
    expect(await store.findSession('live')).toBeNull();
  });

  it('extends a session', async () => {
    const user = await store.signIn({ orcid: '0000-0000-0000-0003', displayName: null });
    await store.createSession({ id: 'extend', userId: user.id, expiresAt: inOneDay() });
    const later = new Date(Date.now() + 10 * 86_400_000);
    await store.extendSession('extend', later);
    expect((await store.findSession('extend'))?.expiresAt).toBe(later.toISOString());
  });

  it('deleting a user deletes their sessions and data', async () => {
    const user = await store.signIn({ orcid: '0000-0000-0000-0004', displayName: null });
    await store.createSession({ id: 'gone', userId: user.id, expiresAt: inOneDay() });
    const now = new Date().toISOString();
    await handle.pool.query(
      'insert into manuscripts (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)',
      ['m-gone', user.id, now],
    );

    await store.deleteUser(user.id);

    expect(await store.findSession('gone')).toBeNull();
    const { rowCount } = await handle.pool.query('select 1 from manuscripts where user_id = $1', [
      user.id,
    ]);
    expect(rowCount).toBe(0);
  });
});
