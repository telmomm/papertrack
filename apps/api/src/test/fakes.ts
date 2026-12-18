import type { AccountUser, AuthStore } from '@papertrack/db';
import { createApp } from '../app.ts';
import type { AuthOptions } from '../auth/routes.ts';
import type { OrcidClient } from '../auth/orcid.ts';
import type { StoreFactory, TrackingOptions } from '../data/routes.ts';
import type { PortalOptions } from '../portals/routes.ts';
import type { PortalAccountsStore } from '@papertrack/db';
import { testSealer } from '@papertrack/db/testing';
import { elsevierTrackUrlConnector } from '@papertrack/connector-elsevier-track-url';
import type { SubmissionCheck } from '@papertrack/db';

/** In-memory AuthStore with the same semantics as the PostgreSQL one. */
export function memoryAuthStore(now: () => Date = () => new Date()) {
  const users = new Map<string, AccountUser>();
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  let nextId = 1;
  const store: AuthStore = {
    async signIn({ orcid, displayName }) {
      const existing = [...users.values()].find((u) => u.orcid === orcid);
      if (existing) {
        existing.displayName = displayName ?? existing.displayName;
        return { ...existing };
      }
      const user = { id: `user-${nextId++}`, orcid, displayName };
      users.set(user.id, user);
      return { ...user };
    },
    async createSession({ id, userId, expiresAt }) {
      sessions.set(id, { userId, expiresAt });
    },
    async findSession(id) {
      const session = sessions.get(id);
      const user = session && users.get(session.userId);
      if (!session || !user || session.expiresAt <= now()) return null;
      return { user: { ...user }, expiresAt: session.expiresAt.toISOString() };
    },
    async extendSession(id, expiresAt) {
      const session = sessions.get(id);
      if (session) session.expiresAt = expiresAt;
    },
    async deleteSession(id) {
      sessions.delete(id);
    },
    async deleteUser(userId) {
      users.delete(userId);
      for (const [id, session] of sessions) if (session.userId === userId) sessions.delete(id);
    },
    async deleteExpiredSessions() {
      let count = 0;
      for (const [id, session] of sessions) {
        if (session.expiresAt <= now()) {
          sessions.delete(id);
          count++;
        }
      }
      return count;
    },
  };
  return { store, users, sessions };
}

export function fakeOrcid(identity = { orcid: '0000-0002-1825-0097', name: 'Ada Example' }) {
  const exchanged: string[] = [];
  const client: OrcidClient = {
    authorizeUrl: (state) => `https://orcid.example/oauth/authorize?state=${state}`,
    async exchangeCode(code) {
      exchanged.push(code);
      if (code === 'bad') throw new Error('rejected');
      return identity;
    },
  };
  return { client, exchanged };
}

export const PUBLIC_URL = 'https://papertrack.example';

/** Check queue and check states kept in memory. */
export function fakeTracking() {
  const queued: { userId: string; submissionId: string }[] = [];
  const checks = new Map<string, SubmissionCheck>();
  const tracking: TrackingOptions = {
    connectors: [elsevierTrackUrlConnector],
    getCheck: async (userId, submissionId) => checks.get(`${userId}/${submissionId}`) ?? null,
    queue: {
      enqueue: async (job) => {
        queued.push(job);
        return true;
      },
    },
  };
  return { tracking, queued, checks };
}

/** Portal options with a given accounts store (none: any use throws). */
export function fakePortals(
  accounts: PortalAccountsStore = new Proxy({} as PortalAccountsStore, {
    get: () => {
      throw new Error('no portal accounts store in this test');
    },
  }),
) {
  const queued: { userId: string; accountId: string }[] = [];
  const portals: PortalOptions = {
    accounts,
    sealer: testSealer,
    queue: {
      enqueue: async (job) => {
        queued.push(job);
        return true;
      },
    },
  };
  return { portals, queued };
}

export function testApp(
  overrides: Partial<AuthOptions> = {},
  storeFor: StoreFactory = () => {
    throw new Error('no data store in this test');
  },
) {
  const memory = memoryAuthStore(overrides.now);
  const orcid = fakeOrcid();
  const app = createApp({
    version: 'test',
    pingDatabase: async () => true,
    storeFor,
    tracking: fakeTracking().tracking,
    portals: fakePortals().portals,
    auth: {
      store: memory.store,
      orcid: orcid.client,
      publicUrl: PUBLIC_URL,
      sessionDays: 30,
      ...overrides,
    },
  });
  return { app, memory, orcid };
}

/** Cookies set by a response, as `name=value` pairs for the next request. */
export function cookiesFrom(response: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(';')[0] ?? '';
    const index = pair.indexOf('=');
    cookies[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return cookies;
}

export function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, value]) => value !== '')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}
