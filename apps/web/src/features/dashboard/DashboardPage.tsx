import { useMemo } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '../../components/Button.tsx';
import { Card, EmptyState, Loading, PageHeader, SectionTitle } from '../../components/Layout.tsx';
import { useOverview } from '../../data/hooks.ts';
import { useSession } from '../../data/session.ts';
import { MoveLocalData } from '../account/MoveLocalData.tsx';
import { manuscriptLabel, submissionLabel } from '../../data/summaries.ts';
import { formatDate } from '../../lib/dates.ts';
import { StatusBadge } from '../status/StatusBadge.tsx';
import { SubmissionRow } from '../submissions/SubmissionRow.tsx';
import { Welcome } from './Welcome.tsx';

const RECENT_EVENTS = 6;

export function DashboardPage() {
  const overview = useOverview();
  const { state: session } = useSession();
  const signedIn = session.status === 'ready' && session.user !== null;

  const view = useMemo(() => {
    if (!overview) return null;
    const active = overview.submissions.filter((s) => !s.closed);
    const closed = overview.submissions.filter((s) => s.closed);
    const summaryById = new Map(overview.submissions.map((s) => [s.submission.id, s]));
    const recent = [...overview.events]
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
      .slice(0, RECENT_EVENTS)
      .map((event) => ({ event, summary: summaryById.get(event.submissionId) }));
    const accepted = overview.submissions.filter((s) =>
      s.events.some((e) => e.eventType === 'accepted'),
    ).length;
    return { active, closed, recent, accepted };
  }, [overview]);

  if (!overview || !view) return <Loading />;
  if (overview.manuscripts.length === 0) {
    return (
      <div className="space-y-6">
        {signedIn && <MoveLocalData />}
        <Welcome />
      </div>
    );
  }

  const stats = [
    { label: 'Active submissions', value: view.active.length },
    { label: 'Manuscripts', value: overview.manuscripts.length },
    { label: 'Accepted', value: view.accepted },
  ];

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Dashboard"
        title="Your submissions at a glance"
        actions={<ButtonLink to="/track">+ Track a submission</ButtonLink>}
      />

      <dl className="grid grid-cols-3 gap-3 sm:gap-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="px-4 py-4 sm:px-6">
            <dt className="text-xs text-brand-slate sm:text-sm">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{stat.value}</dd>
          </Card>
        ))}
      </dl>

      <section aria-labelledby="active-heading">
        <SectionTitle>
          <span id="active-heading">Active submissions</span>
        </SectionTitle>
        {view.active.length === 0 ? (
          <EmptyState
            title="No active submissions"
            actions={
              <ButtonLink to="/track" variant="secondary">
                Track a submission
              </ButtonLink>
            }
          >
            Track a submission to follow its editorial status here.
          </EmptyState>
        ) : (
          <Card>
            <ul className="divide-y divide-[#e6eff3]">
              {view.active.map((summary) => (
                <SubmissionRow key={summary.submission.id} summary={summary} showManuscript />
              ))}
            </ul>
          </Card>
        )}
      </section>

      {view.recent.length > 0 && (
        <section aria-labelledby="recent-heading">
          <SectionTitle>
            <span id="recent-heading">Recently recorded</span>
          </SectionTitle>
          <Card>
            <ul className="divide-y divide-[#e6eff3]">
              {view.recent.map(({ event, summary }) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3"
                >
                  <StatusBadge event={event} />
                  {summary && (
                    <Link
                      to={`/submissions/${summary.submission.id}`}
                      className="min-w-0 flex-1 truncate text-sm hover:underline"
                    >
                      {manuscriptLabel(summary.manuscript)} — {submissionLabel(summary.submission)}
                    </Link>
                  )}
                  <span className="text-xs text-brand-slate">
                    {formatDate(event.occurredAt ?? event.observedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {view.closed.length > 0 && (
        <section aria-labelledby="closed-heading">
          <SectionTitle>
            <span id="closed-heading">Closed submissions</span>
          </SectionTitle>
          <Card>
            <ul className="divide-y divide-[#e6eff3]">
              {view.closed.map((summary) => (
                <SubmissionRow key={summary.submission.id} summary={summary} showManuscript />
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
