import { useNavigate, useParams } from 'react-router';
import { useConfirm } from '../../app/confirm-context.ts';
import { NotFound } from '../../app/RouteError.tsx';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { Card, EmptyState, Loading, PageHeader, SectionTitle } from '../../components/Layout.tsx';
import { useManuscriptDetail } from '../../data/hooks.ts';
import { store } from '../../data/store.ts';
import { manuscriptTitle } from '../../data/summaries.ts';
import { SubmissionRow } from '../submissions/SubmissionRow.tsx';

export function ManuscriptDetailPage() {
  const { manuscriptId = '' } = useParams();
  const detail = useManuscriptDetail(manuscriptId);
  const navigate = useNavigate();
  const confirm = useConfirm();

  if (detail === undefined) return <Loading />;
  if (detail === null) return <NotFound what="manuscript" />;

  const { manuscript, submissions } = detail;
  const eventCount = submissions.reduce((total, s) => total + s.events.length, 0);

  async function handleDelete() {
    const confirmed = await confirm({
      title: 'Delete this manuscript?',
      body: (
        <>
          <strong>{manuscriptTitle(manuscript)}</strong> will be permanently deleted from this
          browser, together with its {submissions.length} submission(s) and {eventCount} recorded
          event(s).
        </>
      ),
      confirmLabel: 'Delete manuscript',
      tone: 'danger',
    });
    if (!confirmed) return;
    await store.manuscripts.delete(manuscript.id);
    await navigate('/manuscripts', { replace: true });
  }

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Manuscript"
        title={manuscriptTitle(manuscript)}
        actions={
          <>
            <ButtonLink to={`/manuscripts/${manuscript.id}/edit`} variant="secondary">
              Edit
            </ButtonLink>
            <Button variant="danger" onClick={() => void handleDelete()}>
              Delete
            </Button>
          </>
        }
      >
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {manuscript.shortTitle && (
            <>
              <dt className="text-brand-slate">Short title</dt>
              <dd>{manuscript.shortTitle}</dd>
            </>
          )}
          {manuscript.authors.length > 0 && (
            <>
              <dt className="text-brand-slate">Authors</dt>
              <dd>{manuscript.authors.join(', ')}</dd>
            </>
          )}
          {manuscript.doi && (
            <>
              <dt className="text-brand-slate">DOI</dt>
              <dd>
                <a
                  href={`https://doi.org/${encodeURIComponent(manuscript.doi).replaceAll('%2F', '/')}`}
                  className="underline decoration-brand-teal underline-offset-2"
                  rel="noreferrer noopener"
                  target="_blank"
                >
                  {manuscript.doi}
                </a>
              </dd>
            </>
          )}
        </dl>
      </PageHeader>

      <section aria-labelledby="submissions-heading">
        <SectionTitle
          actions={
            submissions.length > 0 && (
              <ButtonLink to={`/track?manuscript=${manuscript.id}`} size="sm">
                + Resubmit
              </ButtonLink>
            )
          }
        >
          <span id="submissions-heading">Submissions</span>
        </SectionTitle>
        {submissions.length === 0 ? (
          <EmptyState
            title="Not submitted anywhere yet"
            actions={
              <ButtonLink to={`/track?manuscript=${manuscript.id}`}>Track a submission</ButtonLink>
            }
          >
            Track each journal you send this manuscript to. If it is rejected, resubmit it: the
            history of the previous submission is kept.
          </EmptyState>
        ) : (
          <Card>
            <ul className="divide-y divide-[#e6eff3]">
              {submissions.map((summary) => (
                <SubmissionRow key={summary.submission.id} summary={summary} />
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
