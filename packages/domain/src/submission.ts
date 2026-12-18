import { type DomainContext, nowIso, systemContext } from './context.ts';
import { DomainValidationError } from './errors.ts';
import { createManuscript } from './manuscript.ts';
import { parseWith } from './parse.ts';
import { getPublisher, isTrackingUrlFor } from './publishers.ts';
import { type Manuscript, type Submission, SubmissionSchema } from './schemas.ts';

/** User-editable fields of a submission. */
export interface SubmissionInput {
  journalName?: string | null;
  publisherId?: string | null;
  platformId?: string | null;
  submissionReference?: string | null;
  /** `YYYY-MM-DD` or a UTC ISO instant. */
  submittedAt?: string | null;
  /** Personal https tracking link. */
  trackingUrl?: string | null;
}

export type SubmissionPatch = Partial<SubmissionInput>;

/**
 * Create a submission of a manuscript to a journal. A manuscript can have
 * many submissions over time (e.g. after a rejection).
 */
export function createSubmission(
  manuscriptId: string,
  input: SubmissionInput,
  ctx: DomainContext = systemContext,
): Submission {
  const now = nowIso(ctx);
  return parseWith(
    SubmissionSchema,
    {
      journalName: null,
      publisherId: null,
      platformId: null,
      submissionReference: null,
      submittedAt: null,
      trackingUrl: null,
      ...input,
      id: ctx.newId(),
      manuscriptId,
      createdAt: now,
      updatedAt: now,
      revision: 0,
    },
    'Invalid submission',
  );
}

/** Apply a patch to a submission, bumping `updatedAt` and `revision`. */
export function updateSubmission(
  current: Submission,
  patch: SubmissionPatch,
  ctx: DomainContext = systemContext,
): Submission {
  return parseWith(
    SubmissionSchema,
    {
      ...current,
      ...patch,
      id: current.id,
      manuscriptId: current.manuscriptId,
      createdAt: current.createdAt,
      updatedAt: nowIso(ctx),
      revision: current.revision + 1,
    },
    'Invalid submission',
  );
}

/** What the user gives when they start tracking a submission. */
export interface TrackSubmissionInput extends SubmissionInput {
  /** Link to an existing manuscript (e.g. a resubmission after a rejection). */
  manuscriptId?: string | null;
  /** Title for the implicit manuscript, when no `manuscriptId` is given. */
  title?: string | null;
}

export interface TrackedSubmission {
  /** The implicitly created manuscript, or `null` when an existing one was linked. */
  manuscript: Manuscript | null;
  submission: Submission;
}

/**
 * Start tracking a submission. Manuscripts are implicit: one is created
 * unless the submission is linked to an existing manuscript. A tracking link
 * must belong to the chosen publisher.
 */
export function trackSubmission(
  input: TrackSubmissionInput,
  ctx: DomainContext = systemContext,
): TrackedSubmission {
  const { manuscriptId, title, ...submissionInput } = input;
  const publisher = getPublisher(submissionInput.publisherId);
  const trackingUrl = submissionInput.trackingUrl?.trim() || null;

  if (trackingUrl === null && publisher?.trackingMethod === 'tracking_url') {
    const message = `Paste your ${publisher.name} tracking link.`;
    throw new DomainValidationError('Invalid submission', [`trackingUrl: ${message}`], {
      trackingUrl: message,
    });
  }
  if (
    trackingUrl !== null &&
    publisher !== undefined &&
    !isTrackingUrlFor(publisher, trackingUrl)
  ) {
    const message =
      publisher.trackingMethod === 'tracking_url'
        ? `This is not ${/^[AEIOU]/i.test(publisher.name) ? 'an' : 'a'} ${publisher.name} tracking link.`
        : `${publisher.name} does not provide tracking links.`;
    throw new DomainValidationError('Invalid submission', [`trackingUrl: ${message}`], {
      trackingUrl: message,
    });
  }

  const manuscript = manuscriptId ? null : createManuscript({ title: title ?? null }, ctx);
  const submission = createSubmission(
    manuscript?.id ?? (manuscriptId as string),
    { ...submissionInput, trackingUrl },
    ctx,
  );
  return { manuscript, submission };
}
