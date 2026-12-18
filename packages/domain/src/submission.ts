import { type DomainContext, nowIso, systemContext } from './context.ts';
import { parseWith } from './parse.ts';
import { type Submission, SubmissionSchema } from './schemas.ts';

/** User-editable fields of a submission. */
export interface SubmissionInput {
  journalName: string;
  publisherId?: string | null;
  platformId?: string | null;
  submissionReference?: string | null;
  /** `YYYY-MM-DD` or a UTC ISO instant. */
  submittedAt?: string | null;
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
      publisherId: null,
      platformId: null,
      submissionReference: null,
      submittedAt: null,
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
