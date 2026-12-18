import { readFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import {
  connectDatabase,
  createAuthStore,
  createChecksStore,
  createPgStore,
  createPortalAccountsStore,
  pingDatabase,
} from '@papertrack/db';
import { createSealer } from '@papertrack/vault';
import { createApp } from './app.ts';
import { createOrcidClient } from './auth/orcid.ts';
import { loadConfig } from './config.ts';
import { createQueues } from './queues.ts';

const config = loadConfig();
const database = connectDatabase(config.DATABASE_URL);
const checks = createChecksStore(database.db);
const queues = createQueues(config.DATABASE_URL);
const sealer = createSealer(readFileSync(config.VAULT_PUBLIC_KEY_FILE, 'utf8'));

const orcid =
  config.ORCID_CLIENT_ID && config.ORCID_CLIENT_SECRET
    ? createOrcidClient({
        baseUrl: config.ORCID_BASE_URL,
        clientId: config.ORCID_CLIENT_ID,
        clientSecret: config.ORCID_CLIENT_SECRET,
        redirectUri: new URL('/api/v1/auth/orcid/callback', config.PUBLIC_URL).toString(),
      })
    : null;
if (!orcid) {
  console.warn(
    JSON.stringify({ level: 'warn', msg: 'ORCID_CLIENT_ID/SECRET not set: sign-in disabled' }),
  );
}

const app = createApp({
  version: config.APP_VERSION,
  pingDatabase: () => pingDatabase(database.pool),
  storeFor: (userId) => createPgStore(database.db, userId, { vault: sealer }),
  tracking: {
    connectors: [elsevierTrackUrlConnector],
    getCheck: (userId, submissionId) => checks.get(userId, submissionId),
    queue: queues.checks,
  },
  portals: {
    accounts: createPortalAccountsStore(database.db),
    sealer,
    queue: queues.portalTests,
  },
  auth: {
    store: createAuthStore(database.db),
    orcid,
    publicUrl: config.PUBLIC_URL,
    sessionDays: config.SESSION_DAYS,
    devLogin: config.AUTH_DEV_LOGIN,
  },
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
  await queues.stop();
  await database.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
