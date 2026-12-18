/**
 * Shared vocabulary of the PaperTrack domain.
 *
 * These lists are the canonical, extensible set of values used across the
 * web app, the Worker and the connectors. Publisher-specific wording must
 * always be preserved separately as `rawStatus`; a normalized value is only
 * assigned when there is a reliable mapping.
 */

/** Normalized editorial event types (extensible). */
export const NORMALIZED_EVENT_TYPES = [
  'submission_received',
  'technical_check_started',
  'technical_check_completed',
  'technical_check_failed',
  'editor_assigned',
  'reviewers_invited',
  'under_review',
  'reviewer_invitation_accepted',
  'reviewer_invitation_declined',
  'review_report_received',
  'review_round_completed',
  'decision_pending',
  'minor_revision_requested',
  'major_revision_requested',
  'revision_submitted',
  'accepted',
  'rejected',
  'withdrawn',
  'production_started',
  'proof_received',
  'published_online',
  'published_in_issue',
] as const;

export type NormalizedEventType = (typeof NORMALIZED_EVENT_TYPES)[number];

/**
 * Event types after which a submission is no longer in the editorial process.
 * `accepted` is not closed: production steps usually follow.
 */
export const CLOSED_EVENT_TYPES = [
  'rejected',
  'withdrawn',
  'published_online',
  'published_in_issue',
] as const satisfies readonly NormalizedEventType[];

/** `true` only for a known closing event; an unknown status never closes a submission. */
export function isClosedEventType(value: NormalizedEventType | null): boolean {
  return value !== null && (CLOSED_EVENT_TYPES as readonly string[]).includes(value);
}

/** Where a piece of data came from. */
export const SOURCE_TYPES = [
  'official_api',
  'official_tracking_url',
  /** Captured by the author from their own signed-in portal page (bookmarklet or paste). */
  'official_portal_capture',
  'manual_user_input',
  'derived',
] as const;

export type SourceType = (typeof SOURCE_TYPES)[number];

/** How certain PaperTrack is about a piece of data. */
export const CONFIDENCE_LEVELS = ['confirmed', 'inferred', 'manual', 'unknown'] as const;

export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

export function isNormalizedEventType(value: unknown): value is NormalizedEventType {
  return isOneOf(NORMALIZED_EVENT_TYPES, value);
}

export function isSourceType(value: unknown): value is SourceType {
  return isOneOf(SOURCE_TYPES, value);
}

export function isConfidence(value: unknown): value is Confidence {
  return isOneOf(CONFIDENCE_LEVELS, value);
}
