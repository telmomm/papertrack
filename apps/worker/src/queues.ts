/**
 * Job queues (pg-boss, stored in PostgreSQL schema `pgboss`).
 * - `schedule`: cron tick that enqueues the checks that are due (Milestone S4).
 * - `check-submission`: check one submission with a tracking link (S4).
 * - `sync-portal-account`: read every submission of a portal account (S6, S7).
 */
export const QUEUES = {
  schedule: 'schedule',
  checkSubmission: 'check-submission',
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
