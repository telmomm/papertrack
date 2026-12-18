import {
  ConnectorError,
  type ConnectorContext,
  type ConnectorResult,
  type ObservedEventDraft,
  type TrackingConnector,
  type TrackingInput,
} from '@papertrack/connector-core';
import {
  getPublisher,
  isTrackingUrlFor,
  type NormalizedEventType,
  parseHttpsUrl,
} from '@papertrack/domain';
import { z } from 'zod';

/**
 * Elsevier "Track your submission" (https://track.authorhub.elsevier.com/?uuid=…).
 *
 * The tracking page is a static app that reads a public JSON endpoint keyed by
 * the link's `uuid`. The endpoint allows cross-origin requests, so this
 * connector runs in the browser: the link never reaches PaperTrack servers.
 * See docs/connectors/elsevier-track-url.md.
 */
export const ELSEVIER_TRACKER_API =
  'https://tnlkuelk67.execute-api.us-east-1.amazonaws.com/tracker/';

const CONNECTOR_ID = 'elsevier-track-url';
const TIMEOUT_MS = 15_000;
const publisher = (() => {
  const found = getPublisher('elsevier');
  if (!found) throw new Error('The Elsevier publisher is missing from the catalogue');
  return found;
})();

/** Status codes and the wording Elsevier's tracking page shows for them. */
const STATUS_CODES: ReadonlyMap<number, { label: string; type: NormalizedEventType }> = new Map([
  [3, { label: 'Under Review', type: 'under_review' }],
  [23, { label: 'Under Review', type: 'under_review' }],
  [4, { label: 'Required Reviews Complete', type: 'review_round_completed' }],
]);
/** The tracking page shows this for every other code; its meaning is not documented. */
const OTHER_STATUS_LABEL = 'Review Complete';

/** Review counters come as text such as "0" or "2+". */
const CountSchema = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => (value === null || value === undefined ? null : String(value).trim()));

const epochSeconds = z.number().int().positive().nullish();

/**
 * The fields PaperTrack uses. Author names are present in the response but
 * deliberately ignored (and never stored).
 */
const TrackerResponseSchema = z.object({
  ManuscriptTitle: z.string().nullish(),
  JournalName: z.string().nullish(),
  PubdNumber: z.string().nullish(),
  Status: z.number().int(),
  SubmissionDate: epochSeconds,
  LastUpdated: epochSeconds,
  LatestRevisionNumber: z.number().int().nonnegative().nullish(),
  ReviewSummary: z
    .object({
      ReviewsCompleted: CountSchema,
      ReviewInvitationsAccepted: CountSchema,
      ReviewInvitationsSent: CountSchema,
    })
    .nullish(),
});
export type ElsevierTrackerResponse = z.infer<typeof TrackerResponseSchema>;

/** The tracking id of a valid Elsevier tracking link, or `null`. */
export function elsevierTrackingId(trackingUrl: string): string | null {
  if (!isTrackingUrlFor(publisher, trackingUrl)) return null;
  return parseHttpsUrl(trackingUrl)?.searchParams.get('uuid')?.toLowerCase() ?? null;
}

function toIso(seconds: number | null | undefined): string | null {
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
}

/** Map a validated tracker response to a connector result (pure; exported for tests). */
export function mapTrackerResponse(
  data: ElsevierTrackerResponse,
  observedAt: string,
): ConnectorResult {
  const known = STATUS_CODES.get(data.Status);
  const revision = data.LatestRevisionNumber ?? 0;
  const submittedAt = toIso(data.SubmissionDate);
  const lastReviewActivity = toIso(data.LastUpdated);

  const events: ObservedEventDraft[] = [];
  if (submittedAt) {
    events.push({
      eventType: 'submission_received',
      rawStatus: null,
      occurredAt: submittedAt,
      sourceEventId: 'submitted',
      confidence: 'confirmed',
    });
  }
  if (revision > 0) {
    events.push({
      eventType: 'revision_submitted',
      rawStatus: `${ordinal(revision)} revision`,
      occurredAt: null,
      sourceEventId: `revision:${revision}`,
      confidence: 'confirmed',
    });
  }

  const evidence: Record<string, string> = {
    // Status within a revision: a new revision under review is a new status, even with the same code.
    status: `${data.Status}/r${revision}`,
    statusCode: String(data.Status),
    statusLabel: known?.label ?? OTHER_STATUS_LABEL,
    revision: String(revision),
  };
  const review = data.ReviewSummary;
  if (review?.ReviewInvitationsSent) evidence.reviewInvitationsSent = review.ReviewInvitationsSent;
  if (review?.ReviewInvitationsAccepted) {
    evidence.reviewInvitationsAccepted = review.ReviewInvitationsAccepted;
  }
  if (review?.ReviewsCompleted) evidence.reviewsCompleted = review.ReviewsCompleted;
  if (lastReviewActivity) evidence.lastReviewActivity = lastReviewActivity;

  return {
    connectorId: CONNECTOR_ID,
    sourceType: 'official_tracking_url',
    observedAt,
    rawStatus: known?.label ?? OTHER_STATUS_LABEL,
    normalizedStatus: known?.type ?? null,
    confidence: known ? 'confirmed' : 'unknown',
    details: {
      journalName: text(data.JournalName),
      manuscriptTitle: text(data.ManuscriptTitle),
      submissionReference: text(data.PubdNumber),
      submittedAt,
    },
    events,
    evidence,
    statusKey: 'status',
  };
}

export const elsevierTrackUrlConnector: TrackingConnector = {
  id: CONNECTOR_ID,
  publisherId: 'elsevier',
  displayName: 'Elsevier Track your submission',
  runtime: 'browser',
  capabilities: {
    trackingUrl: true,
    officialApi: false,
    authenticatedAccess: false,
    statusHistory: false,
    assignedEditor: false,
    reviewerCounts: true,
    reviewReports: false,
    productionStatus: false,
  },

  canHandle: (input: TrackingInput) => elsevierTrackingId(input.trackingUrl) !== null,

  async fetchSnapshot(input: TrackingInput, context: ConnectorContext): Promise<ConnectorResult> {
    const id = elsevierTrackingId(input.trackingUrl);
    if (id === null) {
      throw new ConnectorError('invalid_input', 'This is not an Elsevier tracking link.');
    }

    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
    let response: Awaited<ReturnType<ConnectorContext['fetch']>>;
    try {
      response = await context.fetch(`${ELSEVIER_TRACKER_API}${encodeURIComponent(id)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
    } catch (error) {
      if (timeout.aborted) {
        throw new ConnectorError('timeout', 'Elsevier did not answer in time.');
      }
      if (context.signal?.aborted) throw error;
      throw new ConnectorError('network_error', 'Elsevier could not be reached.');
    }

    if (response.status === 404) {
      throw new ConnectorError(
        'not_found',
        'Elsevier does not recognize this tracking link. It may have expired.',
      );
    }
    if (response.status === 429) {
      throw new ConnectorError('rate_limited', 'Elsevier asked to wait before checking again.');
    }
    if (!response.ok) {
      throw new ConnectorError(
        'network_error',
        `Elsevier answered with an error (${response.status}).`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ConnectorError('unexpected_response', 'Elsevier answered in an unexpected format.');
    }
    const parsed = TrackerResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ConnectorError('unexpected_response', 'Elsevier answered in an unexpected format.');
    }
    return mapTrackerResponse(parsed.data, context.now().toISOString());
  },
};
