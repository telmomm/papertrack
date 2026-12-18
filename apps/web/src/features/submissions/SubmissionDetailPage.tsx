import { type EditorialEvent, getPublisher, linkHost } from '@papertrack/domain';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useConfirm } from '../../app/confirm-context.ts';
import { NotFound } from '../../app/RouteError.tsx';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { Card, EmptyState, Loading, PageHeader, SectionTitle } from '../../components/Layout.tsx';
import { useSubmissionSummary } from '../../data/hooks.ts';
import { store } from '../../data/store.ts';
import { manuscriptLabel, submissionLabel } from '../../data/summaries.ts';
import { daysSince, formatDate, formatDays } from '../../lib/dates.ts';
import { StatusBadge } from '../status/StatusBadge.tsx';
import { ManualEventForm } from '../timeline/ManualEventForm.tsx';
import { Timeline } from '../timeline/Timeline.tsx';
import { platformName, publisherName } from './catalog.ts';

export function SubmissionDetailPage() {
  const { submissionId = '' } = useParams();
  const summary = useSubmissionSummary(submissionId);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [recording, setRecording] = useState(false);

  if (summary === undefined) return <Loading />;
  if (summary === null) return <NotFound what="submission" />;

  const { submission, manuscript, events, latest } = summary;

  async function handleDelete() {
    const confirmed = await confirm({
      title: 'Delete this submission?',
      body: (
        <>
          The submission to <strong>{submissionLabel(submission)}</strong> and its {events.length}{' '}
          recorded event(s) will be permanently deleted from this browser. The manuscript is kept.
        </>
      ),
      confirmLabel: 'Delete submission',
      tone: 'danger',
    });
    if (!confirmed) return;
    await store.submissions.delete(submission.id);
    await navigate(`/manuscripts/${submission.manuscriptId}`, { replace: true });
  }

  async function handleDeleteEvent(event: EditorialEvent) {
    const confirmed = await confirm({
      title: 'Delete this entry?',
      body: 'Use this to correct a mistake. Entries you record by hand are the only ones that can be deleted.',
      confirmLabel: 'Delete entry',
      tone: 'danger',
    });
    if (confirmed) await store.events.deleteManual(event.id);
  }

  const details: [string, string | null][] = [
    ['Manuscript number', submission.submissionReference],
    ['Submitted', submission.submittedAt ? formatDate(submission.submittedAt) : null],
    ['Publisher', publisherName(submission.publisherId)],
    ['Platform', platformName(submission.platformId)],
    ['Tracking link', submission.trackingUrl ? linkHost(submission.trackingUrl) : null],
  ];
  const publisher = getPublisher(submission.publisherId);

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={
          <Link to={`/manuscripts/${submission.manuscriptId}`} className="hover:underline">
            {manuscriptLabel(manuscript)}
          </Link>
        }
        title={submissionLabel(submission)}
        actions={
          <>
            <ButtonLink to={`/submissions/${submission.id}/edit`} variant="secondary">
              Edit
            </ButtonLink>
            <Button variant="danger" onClick={() => void handleDelete()}>
              Delete
            </Button>
          </>
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-brand-slate">Current status:</span>
          <StatusBadge event={latest} />
          {latest && (
            <span className="text-brand-slate">
              for {formatDays(daysSince(summary.lastActivity))}
            </span>
          )}
        </div>
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <section aria-labelledby="timeline-heading" className="order-2 lg:order-1">
          <SectionTitle
            actions={
              !recording && (
                <Button size="sm" onClick={() => setRecording(true)}>
                  + Record event
                </Button>
              )
            }
          >
            <span id="timeline-heading">Editorial timeline</span>
          </SectionTitle>

          {recording && (
            <Card className="mb-6 p-5">
              <ManualEventForm submissionId={submission.id} onDone={() => setRecording(false)} />
            </Card>
          )}

          {events.length === 0 ? (
            !recording && (
              <EmptyState
                title="No events recorded yet"
                actions={<Button onClick={() => setRecording(true)}>Record the first event</Button>}
              >
                Record what the submission portal shows. Unknown statuses can be kept with their
                original wording.
              </EmptyState>
            )
          ) : (
            <Card className="p-6">
              <Timeline events={events} onDeleteManual={(e) => void handleDeleteEvent(e)} />
            </Card>
          )}
        </section>

        <aside className="order-1 space-y-4 lg:order-2">
          <Card className="p-5">
            <h2 className="text-sm font-bold">Details</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-brand-slate">{label}</dt>
                  <dd>{value ?? <span className="text-brand-slate">Not specified</span>}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <h2 className="text-sm font-bold">Automatic tracking</h2>
            <p className="mt-2 text-sm text-brand-slate">
              {publisher?.trackingMethod === 'tracking_url'
                ? submission.trackingUrl
                  ? 'Tracking link saved. Automatic status reading from it is in development; until then, record events manually.'
                  : 'Add your tracking link (Edit) so PaperTrack can read the status once the connector is ready.'
                : publisher?.trackingMethod === 'portal_capture'
                  ? 'Coming soon: send your portal page to PaperTrack with a bookmark or by pasting it. Until then, record events manually.'
                  : 'No automatic tracking for this publisher yet. Record events manually.'}
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
