import { planObservation } from '@papertrack/connector-core';
import { type Submission, trackSubmission } from '@papertrack/domain';
import {
  type CapturedSubmission,
  capturedToResult,
  normalizeReference,
  type PortalReader,
} from '@papertrack/portal-capture';
import { store } from './store.ts';

export interface ImportCandidate {
  item: CapturedSubmission;
  /** The submission this one updates, matched by manuscript number; `null` = new. */
  existing: Submission | null;
}

/** Match captured submissions to stored ones by manuscript number. */
export async function matchCaptured(
  reader: PortalReader,
  items: readonly CapturedSubmission[],
): Promise<ImportCandidate[]> {
  const byReference = new Map<string, Submission>();
  for (const submission of await store.submissions.list()) {
    const key = normalizeReference(submission.submissionReference);
    if (key && (submission.publisherId === reader.publisherId || submission.publisherId === null)) {
      byReference.set(key, submission);
    }
  }
  return items.map((item) => ({
    item,
    existing: byReference.get(normalizeReference(item.reference) ?? '') ?? null,
  }));
}

/**
 * Store the confirmed candidates: new ones become tracked submissions (with
 * an implicit manuscript); every one gets the observation from the portal.
 */
export async function applyCaptured(
  reader: PortalReader,
  candidates: readonly ImportCandidate[],
  observedAt: string,
): Promise<{ created: number; updated: number }> {
  let created = 0;
  for (const { item, existing } of candidates) {
    let submission = existing ? await store.submissions.get(existing.id) : undefined;
    if (!submission) {
      const tracked = trackSubmission({ publisherId: reader.publisherId });
      await store.submissions.putTracked(tracked);
      submission = tracked.submission;
      created += 1;
    }
    const [manuscript, snapshots] = await Promise.all([
      store.manuscripts.get(submission.manuscriptId),
      store.snapshots.listBySubmission(submission.id),
    ]);
    await store.recordObservation(
      planObservation(capturedToResult(reader, item, observedAt), {
        submission,
        manuscript: manuscript ?? null,
        previousSnapshot: snapshots.filter((s) => s.connectorId === reader.id).at(-1) ?? null,
      }),
    );
  }
  return { created, updated: candidates.length - created };
}
