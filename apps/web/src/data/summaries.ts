import {
  type EditorialEvent,
  eventTimelineDate,
  getPublisher,
  isClosedEventType,
  latestEvent,
  type Manuscript,
  type Submission,
} from '@papertrack/domain';

/** A submission with everything the UI shows about it. */
export interface SubmissionSummary {
  submission: Submission;
  manuscript: Manuscript | null;
  /** Chronological events. */
  events: EditorialEvent[];
  /** Latest known event, or `null` if none was recorded. */
  latest: EditorialEvent | null;
  /** Closed after a known final outcome (rejected, withdrawn, published). */
  closed: boolean;
  /** Date of the latest event, else submission date, else creation date. */
  lastActivity: string;
}

export function summarizeSubmission(
  submission: Submission,
  manuscript: Manuscript | null,
  events: EditorialEvent[],
): SubmissionSummary {
  const latest = latestEvent(events);
  return {
    submission,
    manuscript,
    events,
    latest,
    closed: isClosedEventType(latest?.eventType ?? null),
    lastActivity: latest
      ? eventTimelineDate(latest)
      : (submission.submittedAt ?? submission.createdAt),
  };
}

/** Summaries of many submissions, most recent activity first. */
export function summarizeSubmissions(
  submissions: Submission[],
  manuscripts: Manuscript[],
  events: EditorialEvent[],
): SubmissionSummary[] {
  const manuscriptById = new Map(manuscripts.map((m) => [m.id, m]));
  const eventsBySubmission = new Map<string, EditorialEvent[]>();
  for (const event of events) {
    const list = eventsBySubmission.get(event.submissionId) ?? [];
    list.push(event);
    eventsBySubmission.set(event.submissionId, list);
  }
  return submissions
    .map((submission) =>
      summarizeSubmission(
        submission,
        manuscriptById.get(submission.manuscriptId) ?? null,
        eventsBySubmission.get(submission.id) ?? [],
      ),
    )
    .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
}

export function manuscriptLabel(manuscript: Manuscript | null): string {
  if (!manuscript) return 'Unknown manuscript';
  return manuscript.shortTitle ?? manuscript.title ?? 'Untitled manuscript';
}

/** Journal name, else publisher name, else a placeholder. */
export function submissionLabel(submission: Submission): string {
  if (submission.journalName) return submission.journalName;
  const publisher = getPublisher(submission.publisherId);
  return publisher && publisher.id !== 'other' ? `${publisher.name} journal` : 'Unnamed journal';
}

/** Full title for headings: title, else short title, else a placeholder. */
export function manuscriptTitle(manuscript: Manuscript): string {
  return manuscript.title ?? manuscript.shortTitle ?? 'Untitled manuscript';
}
