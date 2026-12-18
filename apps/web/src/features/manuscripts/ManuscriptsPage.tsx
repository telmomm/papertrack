import { useMemo } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '../../components/Button.tsx';
import { Card, EmptyState, Loading, PageHeader } from '../../components/Layout.tsx';
import { useOverview } from '../../data/hooks.ts';
import { manuscriptLabel, submissionLabel, type SubmissionSummary } from '../../data/summaries.ts';
import { StatusBadge } from '../status/StatusBadge.tsx';

export function ManuscriptsPage() {
  const overview = useOverview();

  const submissionsByManuscript = useMemo(() => {
    const map = new Map<string, SubmissionSummary[]>();
    for (const summary of overview?.submissions ?? []) {
      const list = map.get(summary.submission.manuscriptId) ?? [];
      list.push(summary);
      map.set(summary.submission.manuscriptId, list);
    }
    return map;
  }, [overview]);

  if (!overview) return <Loading />;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Manuscripts"
        title="Your manuscripts"
        description="Each manuscript groups the journals it was submitted to, including resubmissions after a rejection."
        actions={<ButtonLink to="/track">+ Track a submission</ButtonLink>}
      />

      {overview.manuscripts.length === 0 ? (
        <EmptyState
          title="No manuscripts yet"
          actions={<ButtonLink to="/track">Track your first submission</ButtonLink>}
        >
          Manuscripts are created when you track a submission.
        </EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-[#e6eff3]">
            {overview.manuscripts.map((manuscript) => {
              const submissions = submissionsByManuscript.get(manuscript.id) ?? [];
              // Summaries are sorted by most recent activity first.
              const current = submissions[0];
              return (
                <li key={manuscript.id}>
                  <Link
                    to={`/manuscripts/${manuscript.id}`}
                    className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-brand-manuscript sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{manuscriptLabel(manuscript)}</p>
                      <p className="mt-0.5 text-sm text-brand-slate">
                        {submissions.length === 0
                          ? 'No submissions yet'
                          : `${submissions.length} submission${submissions.length === 1 ? '' : 's'}`}
                        {current && ` · latest: ${submissionLabel(current.submission)}`}
                      </p>
                    </div>
                    {current && <StatusBadge event={current.latest} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
