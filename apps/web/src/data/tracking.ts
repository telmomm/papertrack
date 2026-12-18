import {
  ConnectorError,
  planObservation,
  type TrackingConnector,
} from '@papertrack/connector-core';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import type { Submission, TrackingSnapshot } from '@papertrack/domain';
import { store } from './store.ts';

/** Connectors that run in the browser, by publisher. */
const CONNECTORS: readonly TrackingConnector[] = [elsevierTrackUrlConnector];

/** Re-check automatically when the last observation is older than this. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** The connector that can follow this submission automatically, if any. */
export function connectorFor(submission: Submission): TrackingConnector | null {
  const { trackingUrl } = submission;
  if (trackingUrl === null) return null;
  return (
    CONNECTORS.find(
      (connector) =>
        connector.publisherId === submission.publisherId && connector.canHandle({ trackingUrl }),
    ) ?? null
  );
}

export function isStale(snapshot: TrackingSnapshot | null, now = Date.now()): boolean {
  return snapshot === null || now - new Date(snapshot.observedAt).getTime() > STALE_AFTER_MS;
}

/**
 * Ask the publisher for the current status and store what changed. The
 * request goes from this browser straight to the publisher.
 * Throws a {@link ConnectorError} the UI can show.
 */
export async function refreshSubmission(submissionId: string): Promise<{ insertedEvents: number }> {
  const submission = await store.submissions.get(submissionId);
  const connector = submission ? connectorFor(submission) : null;
  if (!submission || !connector || submission.trackingUrl === null) {
    throw new ConnectorError('invalid_input', 'This submission cannot be checked automatically.');
  }

  const result = await connector.fetchSnapshot(
    { trackingUrl: submission.trackingUrl },
    { fetch: (url, init) => globalThis.fetch(url, init), now: () => new Date() },
  );

  // Re-read: the user may have edited the submission while the request was running.
  const [latest, manuscript, snapshots] = await Promise.all([
    store.submissions.get(submissionId),
    store.manuscripts.get(submission.manuscriptId),
    store.snapshots.listBySubmission(submissionId),
  ]);
  if (!latest) return { insertedEvents: 0 };
  const previousSnapshot = snapshots.filter((s) => s.connectorId === connector.id).at(-1) ?? null;

  return store.recordObservation(
    planObservation(result, {
      submission: latest,
      manuscript: manuscript ?? null,
      previousSnapshot,
    }),
  );
}

export function describeTrackingError(error: unknown): string {
  return error instanceof ConnectorError
    ? error.message
    : 'The status could not be checked. Try again later.';
}
