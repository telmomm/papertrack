import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import { connectDatabase, createAuthStore, createChecksStore } from '@papertrack/db';
import { PgBoss } from 'pg-boss';
import {
  type CheckDependencies,
  checkJobKey,
  CheckJobSchema,
  dueChecks,
  runCheck,
} from './checks.ts';
import { loadConfig } from './config.ts';
import { log, QUEUES } from './queues.ts';

/** Connectors the worker runs (the web app has the same list). */
const CONNECTORS = [elsevierTrackUrlConnector];
/** Checks enqueued per tick at most; the rest wait for the next tick. */
const MAX_PER_TICK = 500;

const config = loadConfig();
const database = connectDatabase(config.DATABASE_URL, { max: 4 });
const auth = createAuthStore(database.db);
const deps: CheckDependencies = {
  db: database.db,
  checks: createChecksStore(database.db),
  connectors: CONNECTORS,
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
};

const boss = new PgBoss(config.DATABASE_URL);
boss.on('error', (error) => log('error', 'queue error', { error: String(error) }));

await boss.start();
await boss.createQueue(QUEUES.schedule);
await boss.createQueue(QUEUES.checkSubmission, { policy: 'exclusive' });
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

log('info', 'worker started', { schedule: config.SCHEDULE_CRON });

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
