import type { ConnectorErrorCode } from './contract.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A submission with a tracking link is checked this often. */
export const CHECK_INTERVAL_MS = 6 * HOUR;

/** "Check now" is accepted at most this often per submission. */
export const MANUAL_CHECK_MIN_INTERVAL_MS = 10 * MINUTE;

/** A submission with a final outcome (accepted, rejected…) is looked at again this rarely. */
export const CLOSED_CHECK_INTERVAL_MS = 30 * 24 * HOUR;

/** Waits after 1, 2, 3, 4+ consecutive failures. */
const BACKOFF_MS = [30 * MINUTE, 2 * HOUR, 6 * HOUR, 24 * HOUR] as const;

/** Errors that will not fix themselves soon: wait a day. */
const SLOW_RETRY: readonly ConnectorErrorCode[] = ['invalid_input', 'not_found'];

export type CheckOutcome =
  | { kind: 'success' }
  | { kind: 'closed' }
  | { kind: 'failure'; code: ConnectorErrorCode; failures: number };

/** When to check a submission next. Failures back off; nothing hammers a publisher. */
export function nextCheckAt(outcome: CheckOutcome, now: Date): Date {
  const at = (ms: number) => new Date(now.getTime() + ms);
  switch (outcome.kind) {
    case 'success':
      return at(CHECK_INTERVAL_MS);
    case 'closed':
      return at(CLOSED_CHECK_INTERVAL_MS);
    case 'failure': {
      if (SLOW_RETRY.includes(outcome.code)) return at(24 * HOUR);
      const index = Math.min(Math.max(outcome.failures, 1), BACKOFF_MS.length) - 1;
      return at(BACKOFF_MS[index] ?? 24 * HOUR);
    }
  }
}

/** Whether a manual "check now" may run, given the last check. */
export function canCheckNow(
  lastCheckedAt: string | null,
  now: Date,
): { allowed: true } | { allowed: false; retryAt: Date } {
  if (lastCheckedAt === null) return { allowed: true };
  const retryAt = new Date(new Date(lastCheckedAt).getTime() + MANUAL_CHECK_MIN_INTERVAL_MS);
  return retryAt <= now ? { allowed: true } : { allowed: false, retryAt };
}
