import { createManualEvent, createSubmission, updateSubmission } from '@papertrack/domain';
import { useNavigate, useParams } from 'react-router';
import { NotFound } from '../../app/RouteError.tsx';
import { Loading, PageHeader } from '../../components/Layout.tsx';
import { useManuscript, useSubmission } from '../../data/hooks.ts';
import { store } from '../../data/store.ts';
import { manuscriptLabel } from '../../data/summaries.ts';
import { SubmissionForm } from './SubmissionForm.tsx';

export function NewSubmissionPage() {
  const { manuscriptId = '' } = useParams();
  const navigate = useNavigate();
  const manuscript = useManuscript(manuscriptId);

  if (manuscript === undefined) return <Loading />;
  if (manuscript === null) return <NotFound what="manuscript" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        eyebrow={`New submission · ${manuscriptLabel(manuscript)}`}
        title="Where did you submit it?"
      />
      <SubmissionForm
        submitLabel="Create submission"
        onCancel={() => void navigate(-1)}
        onSubmit={async ({ input, recordReceivedEvent }) => {
          const submission = createSubmission(manuscript.id, input);
          await store.submissions.put(submission);
          if (recordReceivedEvent) {
            await store.events.append(
              createManualEvent({
                submissionId: submission.id,
                eventType: 'submission_received',
                occurredAt: submission.submittedAt,
              }),
            );
          }
          await navigate(`/submissions/${submission.id}`, { replace: true });
        }}
      />
    </div>
  );
}

export function EditSubmissionPage() {
  const { submissionId = '' } = useParams();
  const navigate = useNavigate();
  const submission = useSubmission(submissionId);

  if (submission === undefined) return <Loading />;
  if (submission === null) return <NotFound what="submission" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Edit submission" title={submission.journalName} />
      <SubmissionForm
        initial={submission}
        submitLabel="Save changes"
        onCancel={() => void navigate(-1)}
        onSubmit={async ({ input }) => {
          await store.submissions.put(updateSubmission(submission, input));
          await navigate(`/submissions/${submission.id}`, { replace: true });
        }}
      />
    </div>
  );
}
