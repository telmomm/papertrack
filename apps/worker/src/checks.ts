import {
  checkSubmission,
  ConnectorError,
  type FetchLike,
  findConnector,
  nextCheckAt,
  type TrackingConnector,
} from '@papertrack/connector-core';
import { type ChecksStore, createPgStore, type Database, type DueCheck } from '@papertrack/db';
import { isClosedEventType } from '@papertrack/domain';
import type { Vault } from '@papertrack/vault';
import { z } from 'zod';

export const CheckJobSchema = z.object({
  userId: z.uuid(),
  submissionId: z.string().min(1).max(100),
});
export type CheckJob = z.infer<typeof CheckJobSchema>;

export interface CheckDependencies {
  db: Database;
  /** Opens the sealed tracking links. */
  vault: Vault;
  checks: ChecksStore;
  connectors: readonly TrackingConnector[];
  fetch: FetchLike;
  now(): Date;
}

export type CheckRun = 'checked' | 'failed' | 'closed' | 'unsupported' | 'gone';

/**
 * Check one submission with its publisher and record the outcome and the
 * next check. Never logs or returns the tracking link.
 */
export async function runCheck(deps: CheckDependencies, job: CheckJob): Promise<CheckRun> {
  const store = createPgStore(deps.db, job.userId, { vault: deps.vault });
  const submission = await store.submissions.get(job.submissionId);
  if (!submission) return 'gone';
  const previous = await deps.checks.get(job.userId, job.submissionId);
  const now = deps.now();
  const base = {
    lastCheckedAt: previous?.lastCheckedAt ?? null,
    lastSuccessAt: previous?.lastSuccessAt ?? null,
    lastErrorCode: previous?.lastErrorCode ?? null,
    lastErrorMessage: previous?.lastErrorMessage ?? null,
    failures: previous?.failures ?? 0,
  };

  if (!findConnector(submission, deps.connectors)) {
    // The link was removed or changed to something unsupported.
    await deps.checks.save(job.userId, job.submissionId, {
      ...base,
      nextCheckAt: nextCheckAt({ kind: 'closed' }, now).toISOString(),
    });
    return 'unsupported';
  }

  const latest = (await store.events.listBySubmission(job.submissionId)).at(-1);
  if (isClosedEventType(latest?.eventType ?? null)) {
    await deps.checks.save(job.userId, job.submissionId, {
      ...base,
      nextCheckAt: nextCheckAt({ kind: 'closed' }, now).toISOString(),
    });
    return 'closed';
  }

  try {
    await checkSubmission(store, job.submissionId, deps.connectors, {
      fetch: deps.fetch,
      now: deps.now,
    });
    await deps.checks.save(job.userId, job.submissionId, {
      lastCheckedAt: now.toISOString(),
      lastSuccessAt: now.toISOString(),
      lastErrorCode: null,
      lastErrorMessage: null,
      failures: 0,
      nextCheckAt: nextCheckAt({ kind: 'success' }, now).toISOString(),
    });
    return 'checked';
  } catch (error) {
    const known = error instanceof ConnectorError;
    const failures = base.failures + 1;
    const code = known ? error.code : 'unexpected_response';
    await deps.checks.save(job.userId, job.submissionId, {
      ...base,
      lastCheckedAt: now.toISOString(),
      lastErrorCode: code,
      lastErrorMessage: known ? error.message : 'The status could not be checked.',
      failures,
      nextCheckAt: nextCheckAt({ kind: 'failure', code, failures }, now).toISOString(),
    });
    if (!known) throw error;
    return 'failed';
  }
}

/** The checks that are due now, for the scheduler to enqueue. */
export function dueChecks(deps: CheckDependencies, limit: number): Promise<DueCheck[]> {
  return deps.checks.due({
    now: deps.now(),
    publisherIds: deps.connectors.map((connector) => connector.publisherId),
    limit,
  });
}

/** One job per submission at a time (queue policy `exclusive`). */
export const checkJobKey = (job: CheckJob) => `${job.userId}/${job.submissionId}`;
