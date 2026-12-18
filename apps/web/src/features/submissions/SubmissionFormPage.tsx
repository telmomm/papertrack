import { updateSubmission } from '@papertrack/domain';
import { useNavigate, useParams } from 'react-router';
import { NotFound } from '../../app/RouteError.tsx';
import { Loading, PageHeader } from '../../components/Layout.tsx';
import { useSubmission } from '../../data/hooks.ts';
import { store } from '../../data/store.ts';
import { submissionLabel } from '../../data/summaries.ts';
import { SubmissionForm } from './SubmissionForm.tsx';

export function EditSubmissionPage() {
  const { submissionId = '' } = useParams();
  const navigate = useNavigate();
  const submission = useSubmission(submissionId);

  if (submission === undefined) return <Loading />;
  if (submission === null) return <NotFound what="submission" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Edit submission" title={submissionLabel(submission)} />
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
