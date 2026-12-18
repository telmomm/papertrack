import { Link } from 'react-router';
import { manuscriptLabel, submissionLabel, type SubmissionSummary } from '../../data/summaries.ts';
import { daysSince, formatDate, formatDays } from '../../lib/dates.ts';
import { StatusBadge } from '../status/StatusBadge.tsx';

/** One submission in a list: journal, current status and time in that status. */
export function SubmissionRow({
  summary,
  showManuscript = false,
}: {
  summary: SubmissionSummary;
  showManuscript?: boolean;
}) {
  const { submission, manuscript, latest } = summary;
  return (
    <li>
      <Link
        to={`/submissions/${submission.id}`}
        className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-brand-paper sm:flex-row sm:items-center sm:gap-4"
      >
        <div className="min-w-0 flex-1">
          {showManuscript && (
            <p className="truncate text-sm font-semibold">{manuscriptLabel(manuscript)}</p>
          )}
          <p
            className={`truncate ${showManuscript ? 'text-sm text-brand-slate' : 'font-semibold'}`}
          >
            {submissionLabel(submission)}
            {submission.submissionReference && (
              <span className="text-brand-slate"> · {submission.submissionReference}</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
          <StatusBadge event={latest} />
          <span className="text-xs whitespace-nowrap text-brand-slate">
            {latest ? (
              <>
                since {formatDate(summary.lastActivity)} ·{' '}
                {formatDays(daysSince(summary.lastActivity))}
              </>
            ) : submission.submittedAt ? (
              <>submitted {formatDate(submission.submittedAt)}</>
            ) : null}
          </span>
        </div>
      </Link>
    </li>
  );
}
