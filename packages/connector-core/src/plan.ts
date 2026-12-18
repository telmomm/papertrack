import {
  createObservedEvent,
  createTrackingSnapshot,
  type DomainContext,
  type EditorialEvent,
  type Manuscript,
  type Submission,
  systemContext,
  type TrackingSnapshot,
  updateManuscript,
  updateSubmission,
} from '@papertrack/domain';
import type { ConnectorResult, ObservedEventDraft } from './contract.ts';

/** Everything to store after a connector observation, computed without side effects. */
export interface ObservationPlan {
  /** Updated submission, or `null` if nothing changed. */
  submission: Submission | null;
  /** Updated manuscript, or `null` if nothing changed. */
  manuscript: Manuscript | null;
  /** Candidate events; storage appends them idempotently. */
  events: EditorialEvent[];
  snapshot: TrackingSnapshot;
}

/**
 * Turn a connector result into entities to store:
 * - fills submission and manuscript fields that are still empty (never
 *   overwrites what the user wrote);
 * - adds a status event when the status differs from the previous snapshot of
 *   the same connector (or on the first observation);
 * - records a snapshot of the observation.
 */
export function planObservation(
  result: ConnectorResult,
  current: {
    submission: Submission;
    manuscript: Manuscript | null;
    previousSnapshot: TrackingSnapshot | null;
  },
  ctx: DomainContext = systemContext,
): ObservationPlan {
  const { submission, manuscript, previousSnapshot } = current;
  const { details } = result;

  const submissionPatch = {
    ...(submission.journalName === null && details.journalName
      ? { journalName: details.journalName }
      : {}),
    ...(submission.submissionReference === null && details.submissionReference
      ? { submissionReference: details.submissionReference }
      : {}),
    ...(submission.submittedAt === null && details.submittedAt
      ? { submittedAt: details.submittedAt }
      : {}),
  };
  const manuscriptPatch =
    manuscript && manuscript.title === null && details.manuscriptTitle
      ? { title: details.manuscriptTitle }
      : null;

  const statusValue = result.evidence[result.statusKey] ?? null;
  const previousValue = previousSnapshot?.evidence[result.statusKey] ?? null;
  const statusChanged = previousSnapshot === null || statusValue !== previousValue;

  const drafts: ObservedEventDraft[] = [...result.events];
  if (statusChanged && (result.normalizedStatus !== null || result.rawStatus !== null)) {
    drafts.push({
      eventType: result.normalizedStatus,
      rawStatus: result.rawStatus,
      occurredAt: null,
      // Unique per observed change: a status can come back later (e.g. more reviewers invited).
      sourceEventId: `status:${statusValue ?? 'unknown'}@${result.observedAt}`,
      confidence: result.confidence,
      metadata: { [result.statusKey]: statusValue },
    });
  }

  // Keep the listed order on the timeline: events seen together share one
  // observation, so space their observation times by a millisecond.
  const base = new Date(result.observedAt).getTime();
  const events = drafts.map((draft, index) =>
    createObservedEvent(
      {
        submissionId: submission.id,
        eventType: draft.eventType,
        rawStatus: draft.rawStatus,
        occurredAt: draft.occurredAt,
        sourceType: result.sourceType,
        sourceReference: result.connectorId,
        confidence: draft.confidence,
        sourceEventId: draft.sourceEventId,
        metadata: draft.metadata ?? {},
      },
      { newId: ctx.newId, now: () => new Date(base + index) },
    ),
  );

  return {
    submission:
      Object.keys(submissionPatch).length > 0
        ? updateSubmission(submission, submissionPatch, ctx)
        : null,
    manuscript:
      manuscript && manuscriptPatch ? updateManuscript(manuscript, manuscriptPatch, ctx) : null,
    events,
    snapshot: createTrackingSnapshot(
      {
        submissionId: submission.id,
        connectorId: result.connectorId,
        rawStatus: result.rawStatus,
        normalizedStatus: result.normalizedStatus,
        sourceType: result.sourceType,
        confidence: result.confidence,
        evidence: result.evidence,
      },
      { newId: ctx.newId, now: () => new Date(result.observedAt) },
    ),
  };
}
