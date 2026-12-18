import {
  createManualEvent,
  createManuscript,
  createSubmission,
  type DomainContext,
  type EditorialEvent,
  type NormalizedEventType,
  type PaperTrackData,
  systemContext,
} from '@papertrack/domain';

/**
 * Fictitious example data to explore the app. Every title, journal and
 * reference is made up; none corresponds to a real manuscript.
 */
export function createSampleData(ctx: DomainContext = systemContext): PaperTrackData {
  const events: EditorialEvent[] = [];
  const addEvents = (
    submissionId: string,
    entries: [NormalizedEventType | null, string, string?][],
  ) => {
    for (const [eventType, occurredAt, rawStatus] of entries) {
      events.push(
        createManualEvent(
          { submissionId, eventType, occurredAt, rawStatus: rawStatus ?? null },
          ctx,
        ),
      );
    }
  };

  const imaging = createManuscript(
    {
      title: 'Example: Self-supervised segmentation of microscopy images',
      shortTitle: 'Microscopy segmentation',
      authors: ['A. Example', 'B. Sample'],
    },
    ctx,
  );
  const firstTry = createSubmission(
    imaging.id,
    {
      journalName: 'Example Journal of Imaging',
      submissionReference: 'EJI-D-26-00001',
      submittedAt: '2026-01-12',
    },
    ctx,
  );
  addEvents(firstTry.id, [
    ['submission_received', '2026-01-12'],
    ['technical_check_completed', '2026-01-14'],
    ['editor_assigned', '2026-01-20'],
    ['rejected', '2026-02-03', 'Reject and transfer offered'],
  ]);
  const secondTry = createSubmission(
    imaging.id,
    {
      journalName: 'Sample Letters in Biomedical Engineering',
      submissionReference: 'SLBE-2026-0042',
      submittedAt: '2026-02-20',
    },
    ctx,
  );
  addEvents(secondTry.id, [
    ['submission_received', '2026-02-20'],
    ['editor_assigned', '2026-02-27'],
    ['reviewers_invited', '2026-03-04'],
    [null, '2026-03-18', 'Required Reviews Completed'],
  ]);

  const sensing = createManuscript(
    { title: 'Example: Low-power wearable sensing for gait analysis', authors: ['C. Placeholder'] },
    ctx,
  );
  const sensingSubmission = createSubmission(
    sensing.id,
    { journalName: 'Demo Transactions on Sensors', submittedAt: '2025-11-03' },
    ctx,
  );
  addEvents(sensingSubmission.id, [
    ['submission_received', '2025-11-03'],
    ['major_revision_requested', '2026-01-09'],
    ['revision_submitted', '2026-02-02'],
    ['accepted', '2026-03-05'],
  ]);

  return {
    manuscripts: [imaging, sensing],
    submissions: [firstTry, secondTry, sensingSubmission],
    events,
    snapshots: [],
  };
}
