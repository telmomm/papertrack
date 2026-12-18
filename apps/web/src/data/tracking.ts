import {
  checkSubmission,
  ConnectorError,
  findConnector,
  type TrackingConnector,
} from '@papertrack/connector-core';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import type { Submission, TrackingSnapshot } from '@papertrack/domain';
import { store } from './store.ts';

/** Connectors the app knows, by publisher (the worker has the same list). */
const CONNECTORS: readonly TrackingConnector[] = [elsevierTrackUrlConnector];

/** Re-check automatically when the last observation is older than this. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** The connector that can follow this submission automatically, if any. */
export function connectorFor(submission: Submission): TrackingConnector | null {
  return findConnector(submission, CONNECTORS);
}

export function isStale(snapshot: TrackingSnapshot | null, now = Date.now()): boolean {
  return snapshot === null || now - new Date(snapshot.observedAt).getTime() > STALE_AFTER_MS;
}

/**
 * Ask the publisher for the current status, from this browser, and store
 * what changed. Used without an account; signed in, the server checks.
 * Throws a {@link ConnectorError} the UI can show.
 */
export async function refreshSubmission(submissionId: string): Promise<{ insertedEvents: number }> {
  const { insertedEvents } = await checkSubmission(store, submissionId, CONNECTORS, {
    fetch: (url, init) => globalThis.fetch(url, init),
    now: () => new Date(),
  });
  return { insertedEvents };
}

export function describeTrackingError(error: unknown): string {
  return error instanceof ConnectorError
    ? error.message
    : 'The status could not be checked. Try again later.';
}
