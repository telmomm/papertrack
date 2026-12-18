import { getPublisher, linkHost, type Submission, type TrackingSnapshot } from '@papertrack/domain';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { FormError } from '../../components/Field.tsx';
import { Card } from '../../components/Layout.tsx';
import { useLatestSnapshot } from '../../data/hooks.ts';
import {
  fetchServerCheck,
  requestServerCheck,
  type ServerCheck,
  waitForServerCheck,
} from '../../data/server-checks.ts';
import { useSession } from '../../data/session.ts';
import { store } from '../../data/store.ts';
import {
  connectorFor,
  describeTrackingError,
  isStale,
  refreshSubmission,
} from '../../data/tracking.ts';
import { formatDate, formatDateOrInstant } from '../../lib/dates.ts';

/**
 * Automatic tracking of a submission: last check, what the publisher reports
 * besides the status, and a manual refresh. Signed in, the PaperTrack server
 * checks on a schedule; without an account, this browser checks when the
 * last observation is stale.
 */
export function AutomaticTracking({ submission }: { submission: Submission }) {
  const { state } = useSession();
  const connector = connectorFor(submission);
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

  const signedIn = state.status === 'ready' && state.user !== null;
  return signedIn ? (
    <ServerTracking submission={submission} />
  ) : (
    <BrowserTracking submission={submission} />
  );
}

function Frame({
  submission,
  snapshot,
  children,
}: {
  submission: Submission;
  snapshot: TrackingSnapshot | null | undefined;
  children: ReactNode;
}) {
  const publisher = getPublisher(submission.publisherId);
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
      {children}
    </Card>
  );
}

/** No account: this browser asks the publisher, when the data is stale or on request. */
function BrowserTracking({ submission }: { submission: Submission }) {
  const snapshot = useLatestSnapshot(submission.id);
  const publisher = getPublisher(submission.publisherId);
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
    if (snapshot === undefined || autoChecked.current) return;
    autoChecked.current = true;
    if (isStale(snapshot)) {
      // Deferred so the state updates happen outside the effect body.
      const timer = setTimeout(() => void check(), 0);
      return () => clearTimeout(timer);
    }
  }, [snapshot, check]);

  return (
    <Frame submission={submission} snapshot={snapshot}>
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
    </Frame>
  );
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Signed in: the server checks on a schedule; "Check now" asks it to check sooner. */
function ServerTracking({ submission }: { submission: Submission }) {
  const snapshot = useLatestSnapshot(submission.id);
  const publisher = getPublisher(submission.publisherId);
  const [check, setCheck] = useState<ServerCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const firstCheckRequested = useRef(false);

  const checkNow = useCallback(
    async (previous: string | null) => {
      setChecking(true);
      setMessage(null);
      try {
        const request = await requestServerCheck(submission.id);
        if (request.status === 'too_soon') {
          setMessage(
            request.retryAt
              ? `Checked a moment ago. You can check again at ${timeOf(request.retryAt)}.`
              : 'Checked a moment ago. Try again in a few minutes.',
          );
          return;
        }
        if (request.status === 'failed') {
          setMessage(request.message);
          return;
        }
        const next = await waitForServerCheck(submission.id, previous);
        if (next) setCheck(next);
        store.invalidate();
      } finally {
        setChecking(false);
      }
    },
    [submission.id],
  );

  useEffect(() => {
    let active = true;
    fetchServerCheck(submission.id).then(
      (current) => {
        if (!active) return;
        setCheck(current);
        // A newly tracked submission: fill it in now rather than at the next round.
        if (current.supported && current.lastCheckedAt === null && !firstCheckRequested.current) {
          firstCheckRequested.current = true;
          void checkNow(null);
        }
      },
      () => {
        if (active) setMessage('The tracking state could not be loaded.');
      },
    );
    return () => {
      active = false;
    };
  }, [submission.id, checkNow]);

  const lastChecked = check?.lastCheckedAt ?? snapshot?.observedAt ?? null;

  return (
    <Frame submission={submission} snapshot={snapshot}>
      <p className="mt-4 text-xs text-brand-slate" aria-live="polite">
        {checking
          ? `Checking with ${publisher?.name ?? 'the publisher'}…`
          : lastChecked
            ? `Last checked ${formatDateOrInstant(lastChecked)}`
            : 'Not checked yet'}
        {!checking && check?.nextCheckAt && (
          <> · Next check {formatDateOrInstant(check.nextCheckAt)}</>
        )}
      </p>
      <p className="mt-1 text-xs text-brand-slate">
        PaperTrack checks every 6 hours, even when the app is closed.
      </p>
      {check?.error && !checking && (
        <div className="mt-2">
          <FormError>
            {check.error.message ?? 'The last check failed.'} PaperTrack will try again later.
          </FormError>
        </div>
      )}
      {message && <p className="mt-2 text-sm">{message}</p>}
      <Button
        size="sm"
        variant="secondary"
        className="mt-3"
        onClick={() => void checkNow(check?.lastCheckedAt ?? null)}
        disabled={checking}
      >
        Check now
      </Button>
    </Frame>
  );
}
