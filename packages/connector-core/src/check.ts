import type { PaperTrackStore, Submission } from '@papertrack/domain';
import { type ConnectorContext, ConnectorError, type TrackingConnector } from './contract.ts';
import { planObservation } from './plan.ts';

/** The connector that can follow this submission automatically, if any. */
export function findConnector(
  submission: Submission,
  connectors: readonly TrackingConnector[],
): TrackingConnector | null {
  const { trackingUrl } = submission;
  if (trackingUrl === null) return null;
  return (
    connectors.find(
      (connector) =>
        connector.publisherId === submission.publisherId && connector.canHandle({ trackingUrl }),
    ) ?? null
  );
}

export interface CheckResult {
  connectorId: string;
  insertedEvents: number;
}

/**
 * Ask the publisher for the current status of a submission and store what
 * changed. Used by the web app (browser, no account) and by the worker
 * (server, scheduled). Throws a {@link ConnectorError} the caller can show.
 */
export async function checkSubmission(
  store: PaperTrackStore,
  submissionId: string,
  connectors: readonly TrackingConnector[],
  context: ConnectorContext,
): Promise<CheckResult> {
  const submission = await store.submissions.get(submissionId);
  const connector = submission ? findConnector(submission, connectors) : null;
  if (!submission || !connector || submission.trackingUrl === null) {
    throw new ConnectorError('invalid_input', 'This submission cannot be checked automatically.');
  }

  const result = await connector.fetchSnapshot({ trackingUrl: submission.trackingUrl }, context);

  // Re-read: the submission may have been edited while the request was running.
  const [latest, manuscript, snapshots] = await Promise.all([
    store.submissions.get(submissionId),
    store.manuscripts.get(submission.manuscriptId),
    store.snapshots.listBySubmission(submissionId),
  ]);
  if (!latest) return { connectorId: connector.id, insertedEvents: 0 };
  const previousSnapshot = snapshots.filter((s) => s.connectorId === connector.id).at(-1) ?? null;

  const { insertedEvents } = await store.recordObservation(
    planObservation(result, {
      submission: latest,
      manuscript: manuscript ?? null,
      previousSnapshot,
    }),
  );
  return { connectorId: connector.id, insertedEvents };
}
