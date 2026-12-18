import { serve } from '@hono/node-server';
import { connectDatabase, pingDatabase } from '@papertrack/db';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const database = connectDatabase(config.DATABASE_URL);
const app = createApp({
  version: config.APP_VERSION,
  pingDatabase: () => pingDatabase(database.pool),
});

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(JSON.stringify({ level: 'info', msg: 'api listening', port: info.port }));
});

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(JSON.stringify({ level: 'info', msg: 'shutting down', signal }));
  server.close();
  await database.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
