import { PgBoss } from 'pg-boss';

export interface CheckJob {
  userId: string;
  submissionId: string;
}

/** Hands a check to the worker. */
export interface CheckQueue {
  /** `false` when a check of this submission is already queued or running. */
  enqueue(job: CheckJob): Promise<boolean>;
  stop(): Promise<void>;
}

/** Same queue name and key as the worker (apps/worker/src/queues.ts). */
const QUEUE = 'tracking-check';

/**
 * pg-boss used only to send jobs: no maintenance, no schema changes, no cron
 * (the worker owns those). Started on first use, so the API does not depend
 * on the worker having started first.
 */
export function createCheckQueue(databaseUrl: string): CheckQueue {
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

  return {
    async enqueue(job) {
      const id = await (
        await boss()
      ).send(QUEUE, job, {
        singletonKey: `${job.userId}/${job.submissionId}`,
      });
      return id !== null;
    },
    async stop() {
      if (started) await (await started).stop({ graceful: false });
    },
  };
}
