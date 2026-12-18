import { readFileSync } from 'node:fs';
import type { PortalConnector } from '@papertrack/connector-core';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import {
  connectDatabase,
  createAuthStore,
  createChecksStore,
  createPortalAccountsStore,
} from '@papertrack/db';
import { createVault } from '@papertrack/vault';
import { PgBoss } from 'pg-boss';
import {
  type CheckDependencies,
  checkJobKey,
  CheckJobSchema,
  dueChecks,
  runCheck,
} from './checks.ts';
import { loadConfig } from './config.ts';
import { type PortalDependencies, PortalTestJobSchema, testPortalAccount } from './portals.ts';
import { log, QUEUES } from './queues.ts';
import { resealOldValues } from './vault-maintenance.ts';

/** Connectors the worker runs (the web app has the same list). */
const CONNECTORS = [elsevierTrackUrlConnector];
/** Portals the worker can sign in to (ScholarOne in S6, SNAPP in S7). */
const PORTAL_CONNECTORS: PortalConnector[] = [];
/** Checks enqueued per tick at most; the rest wait for the next tick. */
const MAX_PER_TICK = 500;

const config = loadConfig();
const database = connectDatabase(config.DATABASE_URL, { max: 4 });
const auth = createAuthStore(database.db);
const vault = createVault(readFileSync(config.VAULT_PRIVATE_KEY_FILE, 'utf8'));
const deps: CheckDependencies = {
  db: database.db,
  vault,
  checks: createChecksStore(database.db),
  connectors: CONNECTORS,
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
};
const portals: PortalDependencies = {
  accounts: createPortalAccountsStore(database.db),
  vault,
  connectors: PORTAL_CONNECTORS,
  now: () => new Date(),
};

/** After a key rotation, values sealed with older keys are sealed again. */
async function reseal() {
  try {
    const result = await resealOldValues(database.db, vault);
    if (result.resealed > 0 || result.unreadable > 0) log('info', 'vault reseal', { ...result });
  } catch (error) {
    // Never fatal: it is retried on the next tick.
    log('error', 'vault reseal failed', { error: error instanceof Error ? error.name : 'error' });
  }
}

const boss = new PgBoss(config.DATABASE_URL);
boss.on('error', (error) => log('error', 'queue error', { error: String(error) }));

await boss.start();
await boss.createQueue(QUEUES.schedule);
await boss.createQueue(QUEUES.checkSubmission, { policy: 'exclusive' });
await boss.createQueue(QUEUES.testPortalAccount, { policy: 'exclusive' });
await boss.createQueue(QUEUES.syncPortalAccount);
await boss.schedule(QUEUES.schedule, config.SCHEDULE_CRON);

await boss.work(QUEUES.schedule, async () => {
  const expiredSessions = await auth.deleteExpiredSessions();
  const due = await dueChecks(deps, MAX_PER_TICK);
  let queued = 0;
  for (const job of due) {
    if (await boss.send(QUEUES.checkSubmission, job, { singletonKey: checkJobKey(job) })) {
      queued += 1;
    }
  }
  log('info', 'schedule tick', { expiredSessions, due: due.length, queued });
  await reseal();
});

await boss.work(QUEUES.testPortalAccount, async ([job]) => {
  if (!job) return;
  const parsed = PortalTestJobSchema.safeParse(job.data);
  if (!parsed.success) {
    log('warn', 'invalid portal test job', { job: job.id });
    return;
  }
  const result = await testPortalAccount(portals, parsed.data);
  log('info', 'portal account tested', {
    user: parsed.data.userId,
    account: parsed.data.accountId,
    result,
  });
});

// Two checks at a time: publishers are asked gently.
await boss.work(QUEUES.checkSubmission, { localConcurrency: 2 }, async ([job]) => {
  if (!job) return;
  const parsed = CheckJobSchema.safeParse(job.data);
  if (!parsed.success) {
    log('warn', 'invalid check job', { job: job.id });
    return;
  }
  const started = Date.now();
  const result = await runCheck(deps, parsed.data);
  log('info', 'submission checked', {
    user: parsed.data.userId,
    submission: parsed.data.submissionId,
    result,
    ms: Date.now() - started,
  });
});

await reseal();
log('info', 'worker started', { schedule: config.SCHEDULE_CRON, vaultKey: vault.keyId });

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutting down', { signal });
  await boss.stop({ graceful: true });
  await database.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
