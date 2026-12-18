import { randomUUID } from 'node:crypto';
import { type PortalConnector, PortalSignInError } from '@papertrack/connector-core';
import {
  connectDatabase,
  createAuthStore,
  createPortalAccountsStore,
  type DatabaseHandle,
} from '@papertrack/db';
import {
  createTestDatabase,
  testSealer,
  testServerUrl,
  testVault,
  type TestDatabase,
} from '@papertrack/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type PortalDependencies, testPortalAccount } from './portals.ts';

const PASSWORD = 'correct horse battery staple';

describe.skipIf(!testServerUrl)('portal account tests', () => {
  let database: TestDatabase;
  let handle: DatabaseHandle;
  let users = 0;
  const seen: { username: string; password: string; session: string | null }[] = [];
  let failWith: PortalSignInError | Error | null = null;

  const connector: PortalConnector = {
    portalId: 'springer-nature',
    displayName: 'Fake portal',
    async signIn({ credentials, session }) {
      seen.push({ ...credentials, session });
      if (failWith) throw failWith;
      return { session: 'cookie=fake-session' };
    },
  };

  let deps: PortalDependencies;

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: true });
    handle = connectDatabase(database.url);
    deps = {
      accounts: createPortalAccountsStore(handle.db),
      vault: testVault,
      connectors: [connector],
      now: () => new Date('2026-12-01T10:00:00.000Z'),
    };
  });

  afterAll(async () => {
    await handle.close();
    await database.drop();
  });

  /** An account created as the api does: sealed with the public key only. */
  async function connectedAccount(portalId = 'springer-nature') {
    users += 1;
    const user = await createAuthStore(handle.db).signIn({
      orcid: `0000-0004-0000-${String(users).padStart(4, '0')}`,
      displayName: null,
    });
    const id = randomUUID();
    await deps.accounts.create(user.id, {
      id,
      portalId,
      siteUrl: null,
      label: null,
      usernameHint: 'a•••@uni.example',
      credentialsSealed: testSealer.seal(
        JSON.stringify({ username: 'ada@uni.example', password: PASSWORD }),
        { purpose: 'portal-credentials', userId: user.id, recordId: id },
      ),
    });
    return { userId: user.id, accountId: id };
  }

  it('signs in with the opened credentials and keeps the session sealed', async () => {
    failWith = null;
    const job = await connectedAccount();
    expect(await testPortalAccount(deps, job)).toBe('connected');
    expect(seen.at(-1)).toEqual({ username: 'ada@uni.example', password: PASSWORD, session: null });
    expect(await deps.accounts.get(job.userId, job.accountId)).toMatchObject({
      status: 'connected',
      lastVerifiedAt: '2026-12-01T10:00:00.000Z',
    });
    const secrets = await deps.accounts.secrets(job.userId, job.accountId);
    expect(secrets?.sessionSealed).toMatch(/^pt1\./);
    expect(JSON.stringify(secrets)).not.toContain('fake-session');

    // The next sign-in gets the stored session back.
    await testPortalAccount(deps, job);
    expect(seen.at(-1)?.session).toBe('cookie=fake-session');
  });

  it('a rejected password needs the user’s attention', async () => {
    failWith = new PortalSignInError('wrong_password', 'Rejected.');
    const job = await connectedAccount();
    expect(await testPortalAccount(deps, job)).toBe('needs_attention');
    const account = await deps.accounts.get(job.userId, job.accountId);
    expect(account).toMatchObject({ status: 'needs_attention', attentionReason: 'wrong_password' });
    expect(account?.statusMessage).toMatch(/username or password/);
  });

  it('two-step sign-in and CAPTCHAs need attention too', async () => {
    for (const code of ['two_factor', 'captcha'] as const) {
      failWith = new PortalSignInError(code, 'Blocked.');
      const job = await connectedAccount();
      await testPortalAccount(deps, job);
      expect((await deps.accounts.get(job.userId, job.accountId))?.attentionReason).toBe(code);
    }
  });

  it('a network failure keeps the status and says what happened', async () => {
    failWith = new PortalSignInError('network_error', 'The portal could not be reached.');
    const job = await connectedAccount();
    expect(await testPortalAccount(deps, job)).toBe('failed');
    expect(await deps.accounts.get(job.userId, job.accountId)).toMatchObject({
      status: 'pending',
      statusMessage: 'The portal could not be reached.',
    });
  });

  it('never puts the password in what it stores', async () => {
    failWith = new PortalSignInError('locked', 'Locked.');
    const job = await connectedAccount();
    await testPortalAccount(deps, job);
    const stored = JSON.stringify([
      await deps.accounts.get(job.userId, job.accountId),
      await deps.accounts.secrets(job.userId, job.accountId),
    ]);
    expect(stored).not.toContain(PASSWORD);
  });

  it('does nothing for portals it cannot sign in to, or deleted accounts', async () => {
    const job = await connectedAccount('scholarone');
    expect(await testPortalAccount(deps, job)).toBe('unavailable');
    expect((await deps.accounts.get(job.userId, job.accountId))?.status).toBe('pending');
    expect(await testPortalAccount(deps, { ...job, accountId: randomUUID() })).toBe('gone');
  });
});
