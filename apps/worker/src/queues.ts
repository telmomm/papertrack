/**
 * Job queues (pg-boss, stored in PostgreSQL schema `pgboss`).
 * - `schedule`: cron tick that enqueues the checks that are due.
 * - `tracking-check`: check one submission with a tracking link. Policy
 *   `exclusive` with the submission as key: at most one queued or running
 *   check per submission.
 * - `portal-account-test`: sign in to a portal account to test it. Policy
 *   `exclusive` with the account as key.
 * - `sync-portal-account`: read every submission of a portal account (S6, S7).
 */
export const QUEUES = {
  schedule: 'schedule',
  checkSubmission: 'tracking-check',
  testPortalAccount: 'portal-account-test',
  syncPortalAccount: 'sync-portal-account',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export function log(
  level: 'info' | 'warn' | 'error',
  msg: string,
  fields: Record<string, unknown> = {},
) {
  console.log(JSON.stringify({ level, msg, ...fields }));
}
