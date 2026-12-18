import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthStore } from './auth-store.ts';
import { connectDatabase, type DatabaseHandle } from './client.ts';
import { createPortalAccountsStore } from './portal-accounts-store.ts';
import { createTestDatabase, testServerUrl, type TestDatabase } from './testing.ts';

describe.skipIf(!testServerUrl)('portal accounts store', () => {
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

  async function newUser() {
    const orcid = `0000-0000-0000-${String(++users).padStart(4, '0')}`;
    return (await createAuthStore(handle.db).signIn({ orcid, displayName: null })).id;
  }

  const record = (credentialsSealed = 'pt1.sealed-a') => ({
    id: randomUUID(),
    portalId: 'springer-nature',
    siteUrl: null,
    label: 'Main',
    usernameHint: 'a•••@uni.example',
    credentialsSealed,
  });

  it('lists accounts of their user only, without sealed values', async () => {
    const store = createPortalAccountsStore(handle.db);
    const alice = await newUser();
    const bob = await newUser();
    const created = await store.create(alice, record());
    expect(created).toMatchObject({ status: 'pending', attentionReason: null, label: 'Main' });
    expect(JSON.stringify(await store.list(alice))).not.toContain('pt1.');
    expect(await store.list(bob)).toEqual([]);
    expect(await store.get(bob, created.id)).toBeNull();
    expect(await store.delete(bob, created.id)).toBe(false);
  });

  it('new credentials make the account pending and forget the portal session', async () => {
    const store = createPortalAccountsStore(handle.db);
    const user = await newUser();
    const { id } = await store.create(user, record());
    await store.recordSignIn(user, id, 'pt1.sealed-a', {
      status: 'connected',
      attentionReason: null,
      statusMessage: null,
      lastVerifiedAt: new Date().toISOString(),
      sessionSealed: 'pt1.session',
    });
    expect((await store.get(user, id))?.status).toBe('connected');

    await store.replaceCredentials(user, id, {
      usernameHint: 'b•••@uni.example',
      credentialsSealed: 'pt1.sealed-b',
    });
    expect(await store.get(user, id)).toMatchObject({
      status: 'pending',
      lastVerifiedAt: null,
      usernameHint: 'b•••@uni.example',
    });
    expect(await store.secrets(user, id)).toEqual({
      credentialsSealed: 'pt1.sealed-b',
      sessionSealed: null,
    });
  });

  it('ignores a sign-in result for credentials that changed meanwhile', async () => {
    const store = createPortalAccountsStore(handle.db);
    const user = await newUser();
    const { id } = await store.create(user, record());
    await store.replaceCredentials(user, id, {
      usernameHint: 'x',
      credentialsSealed: 'pt1.sealed-new',
    });
    const applied = await store.recordSignIn(user, id, 'pt1.sealed-a', {
      status: 'needs_attention',
      attentionReason: 'wrong_password',
      statusMessage: 'Wrong password.',
    });
    expect(applied).toBe(false);
    expect((await store.get(user, id))?.status).toBe('pending');
  });

  it('deleting the account or the user deletes the secrets', async () => {
    const store = createPortalAccountsStore(handle.db);
    const user = await newUser();
    const first = await store.create(user, record());
    const second = await store.create(user, record());
    expect(await store.delete(user, first.id)).toBe(true);
    expect(await store.secrets(user, first.id)).toBeNull();
    await createAuthStore(handle.db).deleteUser(user);
    expect(await store.secrets(user, second.id)).toBeNull();
  });
});
