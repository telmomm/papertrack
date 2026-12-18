import { and, eq, gt, lt, sql } from 'drizzle-orm';
import type { Database } from './client.ts';
import { sessions, users } from './schema.ts';

export interface AccountUser {
  id: string;
  orcid: string;
  displayName: string | null;
}

export interface ActiveSession {
  user: AccountUser;
  /** ISO instant. */
  expiresAt: string;
}

/**
 * Users and sessions. Session ids are hashes of the cookie token: the token
 * itself is never stored.
 */
export interface AuthStore {
  /** Create the user on first sign-in, or update name and last sign-in. */
  signIn(input: { orcid: string; displayName: string | null }): Promise<AccountUser>;
  createSession(input: { id: string; userId: string; expiresAt: Date }): Promise<void>;
  /** The session and its user, if it exists and has not expired. */
  findSession(id: string): Promise<ActiveSession | null>;
  extendSession(id: string, expiresAt: Date): Promise<void>;
  deleteSession(id: string): Promise<void>;
  /** Delete the user and, by cascade, everything they own. */
  deleteUser(userId: string): Promise<void>;
  /** Remove expired sessions; returns how many. */
  deleteExpiredSessions(): Promise<number>;
}

const userColumns = { id: users.id, orcid: users.orcid, displayName: users.displayName };

export function createAuthStore(db: Database): AuthStore {
  return {
    async signIn({ orcid, displayName }) {
      const [user] = await db
        .insert(users)
        .values({ orcid, displayName, lastLoginAt: sql`now()` })
        .onConflictDoUpdate({
          target: users.orcid,
          set: {
            displayName: sql`coalesce(excluded.display_name, ${users.displayName})`,
            lastLoginAt: sql`now()`,
          },
        })
        .returning(userColumns);
      if (!user) throw new Error('sign-in did not return a user');
      return user;
    },

    async createSession({ id, userId, expiresAt }) {
      await db.insert(sessions).values({ id, userId, expiresAt: expiresAt.toISOString() });
    },

    async findSession(id) {
      const [row] = await db
        .select({ user: userColumns, expiresAt: sessions.expiresAt })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.id, id), gt(sessions.expiresAt, sql`now()`)))
        .limit(1);
      if (!row) return null;
      return { user: row.user, expiresAt: new Date(row.expiresAt).toISOString() };
    },

    async extendSession(id, expiresAt) {
      await db
        .update(sessions)
        .set({ expiresAt: expiresAt.toISOString() })
        .where(eq(sessions.id, id));
    },

    async deleteSession(id) {
      await db.delete(sessions).where(eq(sessions.id, id));
    },

    async deleteUser(userId) {
      await db.delete(users).where(eq(users.id, userId));
    },

    async deleteExpiredSessions() {
      const deleted = await db
        .delete(sessions)
        .where(lt(sessions.expiresAt, sql`now()`))
        .returning({ id: sessions.id });
      return deleted.length;
    },
  };
}
