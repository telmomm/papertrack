import { getPublisher, linkHost, type Submission } from '@papertrack/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { FormError } from '../../components/Field.tsx';
import { Card } from '../../components/Layout.tsx';
import { useLatestSnapshot } from '../../data/hooks.ts';
import {
  connectorFor,
  describeTrackingError,
  isStale,
  refreshSubmission,
} from '../../data/tracking.ts';
import { formatDate, formatDateOrInstant } from '../../lib/dates.ts';

/**
 * Automatic tracking of a submission: last check, what the publisher reports
 * besides the status, and a manual refresh. Checks again on its own when the
 * last observation is stale.
 */
export function AutomaticTracking({ submission }: { submission: Submission }) {
  const connector = connectorFor(submission);
  const snapshot = useLatestSnapshot(submission.id);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoChecked = useRef(false);

  const check = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      await refreshSubmission(submission.id);
    } catch (e) {
      setError(describeTrackingError(e));
    } finally {
      setChecking(false);
    }
  }, [submission.id]);

  useEffect(() => {
    if (!connector || snapshot === undefined || autoChecked.current) return;
    autoChecked.current = true;
    if (isStale(snapshot)) {
      // Deferred so the state updates happen outside the effect body.
      const timer = setTimeout(() => void check(), 0);
      return () => clearTimeout(timer);
    }
  }, [connector, snapshot, check]);

  const publisher = getPublisher(submission.publisherId);

  if (!connector) {
    return (
      <Card className="p-5">
        <h2 className="text-sm font-bold">Automatic tracking</h2>
        <p className="mt-2 text-sm text-brand-slate">
          {publisher?.trackingMethod === 'tracking_url'
            ? 'Add your tracking link (Edit) so PaperTrack can read the status.'
            : publisher?.trackingMethod === 'portal_account'
              ? 'Coming soon: connect your portal account and PaperTrack will follow this submission. Until then, record events manually.'
              : 'No automatic tracking for this publisher yet. Record events manually.'}
        </p>
      </Card>
    );
  }

  const evidence = snapshot?.evidence ?? {};
  const activity: [string, string | undefined][] = [
    ['Review invitations sent', evidence.reviewInvitationsSent],
    ['Review invitations accepted', evidence.reviewInvitationsAccepted],
    ['Reviews completed', evidence.reviewsCompleted],
  ];
  const hasActivity = activity.some(([, value]) => value !== undefined);

  return (
    <Card className="p-5">
      <h2 className="text-sm font-bold">Automatic tracking</h2>
      <p className="mt-1 text-xs text-brand-slate">
        {publisher?.name ?? 'Publisher'} tracking link ·{' '}
        {submission.trackingUrl ? linkHost(submission.trackingUrl) : ''}
      </p>

      {hasActivity && (
        <dl className="mt-4 space-y-1.5 text-sm" aria-label="Reviewer activity">
          {activity.map(
            ([label, value]) =>
              value !== undefined && (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-brand-slate">{label}</dt>
                  <dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ),
          )}
          {evidence.lastReviewActivity && (
            <div className="flex justify-between gap-3">
              <dt className="text-brand-slate">Last review activity</dt>
              <dd>{formatDate(evidence.lastReviewActivity)}</dd>
            </div>
          )}
        </dl>
      )}

      <p className="mt-4 text-xs text-brand-slate" aria-live="polite">
        {checking
          ? `Checking with ${publisher?.name ?? 'the publisher'}…`
          : snapshot
            ? `Last checked ${formatDateOrInstant(snapshot.observedAt)}`
            : 'Not checked yet'}
      </p>
      {error && (
        <div className="mt-2">
          <FormError>{error}</FormError>
        </div>
      )}
      <Button
        size="sm"
        variant="secondary"
        className="mt-3"
        onClick={() => void check()}
        disabled={checking}
      >
        Check now
      </Button>
    </Card>
  );
}
