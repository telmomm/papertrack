import { randomUUID } from 'node:crypto';
import {
  connectDatabase,
  createAuthStore,
  createPgStore,
  createPortalAccountsStore,
  type DatabaseHandle,
} from '@papertrack/db';
import { createTestDatabase, testServerUrl, type TestDatabase } from '@papertrack/db/testing';
import { trackSubmission } from '@papertrack/domain';
import { createSealer, createVault, generateVaultKeys } from '@papertrack/vault';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resealOldValues } from './vault-maintenance.ts';

const LINK = 'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-00000000a0a0';

describe.skipIf(!testServerUrl)('vault key rotation', () => {
  let database: TestDatabase;
  let handle: DatabaseHandle;

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: true });
    handle = connectDatabase(database.url);
  });

  afterAll(async () => {
    await handle.close();
    await database.drop();
  });

  it('seals old values again with the new key, then the old key can go', async () => {
    const oldKeys = generateVaultKeys();
    const newKeys = generateVaultKeys();
    const oldSealer = createSealer(oldKeys.publicKeyPem);
    const user = await createAuthStore(handle.db).signIn({
      orcid: '0000-0005-0000-0001',
      displayName: null,
    });

    // Data sealed with the old key.
    const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK });
    await createPgStore(handle.db, user.id, { vault: oldSealer }).submissions.putTracked(tracked);
    const accounts = createPortalAccountsStore(handle.db);
    const accountId = randomUUID();
    await accounts.create(user.id, {
      id: accountId,
      portalId: 'springer-nature',
      siteUrl: null,
      label: null,
      usernameHint: 'x',
      credentialsSealed: oldSealer.seal('{"username":"a","password":"b"}', {
        purpose: 'portal-credentials',
        userId: user.id,
        recordId: accountId,
      }),
    });

    // Rotation: new key first, old key kept.
    const rotated = createVault(`${newKeys.privateKeyPem}${oldKeys.privateKeyPem}`);
    expect(await resealOldValues(handle.db, rotated)).toEqual({ resealed: 2, unreadable: 0 });
    expect(await resealOldValues(handle.db, rotated)).toEqual({ resealed: 0, unreadable: 0 });

    // The new key alone opens everything.
    const onlyNew = createVault(newKeys.privateKeyPem);
    const store = createPgStore(handle.db, user.id, { vault: onlyNew });
    expect((await store.submissions.get(tracked.submission.id))?.trackingUrl).toBe(LINK);
    const secrets = await accounts.secrets(user.id, accountId);
    expect(
      onlyNew.open(secrets?.credentialsSealed ?? '', {
        purpose: 'portal-credentials',
        userId: user.id,
        recordId: accountId,
      }),
    ).toContain('"password":"b"');
  });

  it('reports values no key can open, and leaves them alone', async () => {
    const lost = createSealer(generateVaultKeys().publicKeyPem);
    const user = await createAuthStore(handle.db).signIn({
      orcid: '0000-0005-0000-0002',
      displayName: null,
    });
    const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK });
    await createPgStore(handle.db, user.id, { vault: lost }).submissions.putTracked(tracked);
    const result = await resealOldValues(handle.db, createVault(generateVaultKeys().privateKeyPem));
    expect(result.unreadable).toBeGreaterThanOrEqual(1);
  });
});
