import type { FetchLike } from '@papertrack/connector-core';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import {
  connectDatabase,
  createAuthStore,
  createChecksStore,
  createPgStore,
  type DatabaseHandle,
} from '@papertrack/db';
import {
  createTestDatabase,
  testServerUrl,
  testVault,
  type TestDatabase,
} from '@papertrack/db/testing';
import { createManualEvent, trackSubmission } from '@papertrack/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type CheckDependencies, dueChecks, runCheck } from './checks.ts';

const LINK = 'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-0000005ec4e7';

/** Fictitious answer of Elsevier's tracker API (same shape as the real one). */
const tracker = {
  ManuscriptTitle: 'An example manuscript',
  JournalName: 'Journal of Example Studies',
  JournalAcronym: 'JEX',
  PubdNumber: 'JEX-D-26-00001',
  Status: 3,
  SubmissionDate: 1790000000,
  LastUpdated: 1791000000,
  LatestRevisionNumber: 0,
  ReviewSummary: {
    ReviewsCompleted: '0',
    ReviewInvitationsAccepted: '1',
    ReviewInvitationsSent: '2+',
  },
};

describe.skipIf(!testServerUrl)('scheduled checks', () => {
  let database: TestDatabase;
  let handle: DatabaseHandle;
  let users = 0;
  let clock = new Date('2026-10-05T10:00:00.000Z');
  let answer: { status: number; body: unknown } = { status: 200, body: tracker };
  const requests: string[] = [];

  const fakeFetch: FetchLike = async (url) => {
    requests.push(url);
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: async () => answer.body,
    };
  };

  let deps: CheckDependencies;

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: true });
    handle = connectDatabase(database.url);
    deps = {
      db: handle.db,
      vault: testVault,
      checks: createChecksStore(handle.db),
      connectors: [elsevierTrackUrlConnector],
      fetch: fakeFetch,
      now: () => clock,
    };
  });

  afterAll(async () => {
    await handle.close();
    await database.drop();
  });

  async function trackedElsevierSubmission() {
    users += 1;
    const user = await createAuthStore(handle.db).signIn({
      orcid: `0000-0003-0000-${String(users).padStart(4, '0')}`,
      displayName: null,
    });
    const store = createPgStore(handle.db, user.id, { vault: testVault });
    const tracked = trackSubmission({ publisherId: 'elsevier', trackingUrl: LINK });
    await store.submissions.putTracked(tracked);
    return { userId: user.id, submissionId: tracked.submission.id, store };
  }

  it('checks a new submission, fills it in and schedules the next check', async () => {
    const { userId, submissionId, store } = await trackedElsevierSubmission();
    expect(await dueChecks(deps, 100)).toContainEqual({ userId, submissionId });

    expect(await runCheck(deps, { userId, submissionId })).toBe('checked');

    const submission = await store.submissions.get(submissionId);
    expect(submission?.journalName).toBe('Journal of Example Studies');
    expect((await store.events.listBySubmission(submissionId)).at(-1)?.eventType).toBe(
      'under_review',
    );
    expect(await deps.checks.get(userId, submissionId)).toMatchObject({
      lastCheckedAt: clock.toISOString(),
      lastErrorCode: null,
      failures: 0,
      nextCheckAt: '2026-10-05T16:00:00.000Z',
    });
    expect(await dueChecks(deps, 100)).not.toContainEqual({ userId, submissionId });
  });

  it('records failures and backs off', async () => {
    const { userId, submissionId } = await trackedElsevierSubmission();
    answer = { status: 503, body: {} };
    try {
      expect(await runCheck(deps, { userId, submissionId })).toBe('failed');
      expect(await runCheck(deps, { userId, submissionId })).toBe('failed');
    } finally {
      answer = { status: 200, body: tracker };
    }
    const check = await deps.checks.get(userId, submissionId);
    expect(check).toMatchObject({ failures: 2, lastSuccessAt: null });
    expect(check?.lastErrorCode).not.toBeNull();
    expect(check?.nextCheckAt).toBe('2026-10-05T12:00:00.000Z');

    expect(await runCheck(deps, { userId, submissionId })).toBe('checked');
    expect(await deps.checks.get(userId, submissionId)).toMatchObject({
      failures: 0,
      lastErrorCode: null,
    });
  });

  it('stops checking submissions with a final outcome', async () => {
    const { userId, submissionId, store } = await trackedElsevierSubmission();
    await store.events.append(createManualEvent({ submissionId, eventType: 'rejected' }));
    const before = requests.length;

    expect(await runCheck(deps, { userId, submissionId })).toBe('closed');
    expect(requests.length).toBe(before);
    expect((await deps.checks.get(userId, submissionId))?.nextCheckAt).toBe(
      '2026-11-04T10:00:00.000Z',
    );
  });

  it('ignores submissions that were deleted meanwhile', async () => {
    const { userId, submissionId, store } = await trackedElsevierSubmission();
    await store.submissions.delete(submissionId);
    expect(await runCheck(deps, { userId, submissionId })).toBe('gone');
  });

  it('becomes due again when the time comes', async () => {
    const { userId, submissionId } = await trackedElsevierSubmission();
    await runCheck(deps, { userId, submissionId });
    clock = new Date(clock.getTime() + 6 * 3_600_000);
    expect(await dueChecks(deps, 100)).toContainEqual({ userId, submissionId });
  });
});
