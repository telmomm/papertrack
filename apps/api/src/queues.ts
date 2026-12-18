import { PgBoss } from 'pg-boss';

export interface CheckJob {
  userId: string;
  submissionId: string;
}

export interface PortalTestJob {
  userId: string;
  accountId: string;
}

/** Hands a job to the worker; `false` when the same job is already queued or running. */
export interface Queue<Job> {
  enqueue(job: Job): Promise<boolean>;
}

export type CheckQueue = Queue<CheckJob>;
export type PortalTestQueue = Queue<PortalTestJob>;

/** Same queue names and keys as the worker (apps/worker/src/queues.ts). */
const QUEUES = { check: 'tracking-check', portalTest: 'portal-account-test' } as const;

/**
 * pg-boss used only to send jobs: no maintenance, no schema changes, no cron
 * (the worker owns those). Started on first use, so the API does not depend
 * on the worker having started first.
 */
export function createQueues(databaseUrl: string) {
  let started: Promise<PgBoss> | null = null;
  const boss = () => {
    started ??= (async () => {
      const instance = new PgBoss({
        connectionString: databaseUrl,
        supervise: false,
        schedule: false,
        migrate: false,
        max: 2,
      });
      instance.on('error', (error) =>
        console.error(JSON.stringify({ level: 'error', msg: 'queue error', error: String(error) })),
      );
      await instance.start();
      return instance;
    })().catch((error: unknown) => {
      started = null;
      throw error;
    });
    return started;
  };

  const send = async (name: string, data: object, singletonKey: string) =>
    (await (await boss()).send(name, data, { singletonKey })) !== null;

  const checks: CheckQueue = {
    enqueue: (job) => send(QUEUES.check, job, `${job.userId}/${job.submissionId}`),
  };
  const portalTests: PortalTestQueue = {
    enqueue: (job) => send(QUEUES.portalTest, job, `${job.userId}/${job.accountId}`),
  };

  return {
    checks,
    portalTests,
    async stop() {
      if (started) await (await started).stop({ graceful: false });
    },
  };
}
