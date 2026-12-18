import { connectDatabase, createAuthStore } from '@papertrack/db';
import { PgBoss } from 'pg-boss';
import { loadConfig } from './config.ts';
import { log, QUEUES } from './queues.ts';

const config = loadConfig();
const database = connectDatabase(config.DATABASE_URL, { max: 4 });
const auth = createAuthStore(database.db);
const boss = new PgBoss(config.DATABASE_URL);
boss.on('error', (error) => log('error', 'queue error', { error: String(error) }));

await boss.start();
for (const name of Object.values(QUEUES)) {
  await boss.createQueue(name);
}
await boss.schedule(QUEUES.schedule, config.SCHEDULE_CRON);
await boss.work(QUEUES.schedule, async () => {
  // Milestone S4: find submissions and portal accounts that are due and enqueue them.
  const expiredSessions = await auth.deleteExpiredSessions();
  log('info', 'schedule tick', { expiredSessions });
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
