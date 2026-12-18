import type { EditorialEvent, Manuscript, Submission, TrackingSnapshot } from '@papertrack/domain';
import { useStoreQuery } from './use-store-query.ts';
import { store } from './store.ts';
import { type SubmissionSummary, summarizeSubmission, summarizeSubmissions } from './summaries.ts';

/*
 * Reactive reads from the app's store (this browser, or the signed-in
 * user's account). Each hook reloads when data changes through the app, when
 * this browser's data changes in another tab, and when the user signs in or out.
 *
 * Return value convention: `undefined` while loading, `null` when not found.
 */

export interface Overview {
  manuscripts: Manuscript[];
  submissions: SubmissionSummary[];
  events: EditorialEvent[];
}

export function useOverview(): Overview | undefined {
  return useStoreQuery(async () => {
    const [manuscripts, submissions, events] = await Promise.all([
      store.manuscripts.list(),
      store.submissions.list(),
      store.events.list(),
    ]);
    return {
      manuscripts,
      submissions: summarizeSubmissions(submissions, manuscripts, events),
      events,
    };
  }, []);
}

export interface ManuscriptDetail {
  manuscript: Manuscript;
  submissions: SubmissionSummary[];
}

export function useManuscriptDetail(id: string): ManuscriptDetail | null | undefined {
  return useStoreQuery(async () => {
    const manuscript = await store.manuscripts.get(id);
    if (!manuscript) return null;
    const submissions = await store.submissions.listByManuscript(id);
    const events = (
      await Promise.all(submissions.map((s) => store.events.listBySubmission(s.id)))
    ).flat();
    return { manuscript, submissions: summarizeSubmissions(submissions, [manuscript], events) };
  }, [id]);
}

export function useManuscript(id: string): Manuscript | null | undefined {
  return useStoreQuery(async () => (await store.manuscripts.get(id)) ?? null, [id]);
}

export function useSubmissionSummary(id: string): SubmissionSummary | null | undefined {
  return useStoreQuery(async () => {
    const submission = await store.submissions.get(id);
    if (!submission) return null;
    const [manuscript, events] = await Promise.all([
      store.manuscripts.get(submission.manuscriptId),
      store.events.listBySubmission(id),
    ]);
    return summarizeSubmission(submission, manuscript ?? null, events);
  }, [id]);
}

export function useSubmission(id: string): Submission | null | undefined {
  return useStoreQuery(async () => (await store.submissions.get(id)) ?? null, [id]);
}

export function useManuscripts(): Manuscript[] | undefined {
  return useStoreQuery(() => store.manuscripts.list(), []);
}

/** The most recent connector observation of a submission (`null` if none). */
export function useLatestSnapshot(submissionId: string): TrackingSnapshot | null | undefined {
  return useStoreQuery(
    async () => (await store.snapshots.listBySubmission(submissionId)).at(-1) ?? null,
    [submissionId],
  );
}
