import type { AttentionReason, PortalAccountStatus } from '@papertrack/domain';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from './client.ts';
import { portalAccounts } from './schema.ts';

/** A portal account without its sealed values. */
export interface PortalAccount {
  id: string;
  userId: string;
  portalId: string;
  siteUrl: string | null;
  label: string | null;
  usernameHint: string;
  status: PortalAccountStatus;
  attentionReason: AttentionReason | null;
  statusMessage: string | null;
  /** ISO instants. */
  lastVerifiedAt: string | null;
  testRequestedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The sealed values of an account; only the worker can open them. */
export interface PortalAccountSecrets {
  credentialsSealed: string;
  sessionSealed: string | null;
}

export interface NewPortalAccountRecord {
  /** Chosen by the caller: sealed values are bound to it. */
  id: string;
  portalId: string;
  siteUrl: string | null;
  label: string | null;
  usernameHint: string;
  credentialsSealed: string;
}

/** Outcome of a sign-in attempt by the worker. */
export interface SignInOutcome {
  status: PortalAccountStatus;
  attentionReason: AttentionReason | null;
  statusMessage: string | null;
  /** Set on success. */
  lastVerifiedAt?: string;
  /** New sealed session; `null` forgets it; omitted keeps it. */
  sessionSealed?: string | null;
}

export interface PortalAccountsStore {
  list(userId: string): Promise<PortalAccount[]>;
  get(userId: string, id: string): Promise<PortalAccount | null>;
  create(userId: string, account: NewPortalAccountRecord): Promise<PortalAccount>;
  setLabel(userId: string, id: string, label: string | null): Promise<PortalAccount | null>;
  /** New credentials: the account is pending again and its portal session is forgotten. */
  replaceCredentials(
    userId: string,
    id: string,
    credentials: { usernameHint: string; credentialsSealed: string },
  ): Promise<PortalAccount | null>;
  /** Deletes the account and its sealed values. `false` if there was none. */
  delete(userId: string, id: string): Promise<boolean>;
  markTestRequested(userId: string, id: string, at: Date): Promise<void>;
  /** Worker only. */
  secrets(userId: string, id: string): Promise<PortalAccountSecrets | null>;
  /** Worker only. Ignored when the credentials changed since they were read. */
  recordSignIn(
    userId: string,
    id: string,
    credentialsSealed: string,
    outcome: SignInOutcome,
  ): Promise<boolean>;
}

type Row = typeof portalAccounts.$inferSelect;

const iso = (value: string | null) => (value === null ? null : new Date(value).toISOString());

const toAccount = (row: Row): PortalAccount => ({
  id: row.id,
  userId: row.userId,
  portalId: row.portalId,
  siteUrl: row.siteUrl,
  label: row.label,
  usernameHint: row.usernameHint,
  status: row.status as PortalAccountStatus,
  attentionReason: row.attentionReason as AttentionReason | null,
  statusMessage: row.statusMessage,
  lastVerifiedAt: iso(row.lastVerifiedAt),
  testRequestedAt: iso(row.testRequestedAt),
  createdAt: new Date(row.createdAt).toISOString(),
  updatedAt: new Date(row.updatedAt).toISOString(),
});

export function createPortalAccountsStore(db: Database): PortalAccountsStore {
  const own = (userId: string, id: string) =>
    and(eq(portalAccounts.userId, userId), eq(portalAccounts.id, id));
  const now = () => new Date().toISOString();

  async function update(userId: string, id: string, set: Partial<Row>) {
    const [row] = await db
      .update(portalAccounts)
      .set({ ...set, updatedAt: now() })
      .where(own(userId, id))
      .returning();
    return row ? toAccount(row) : null;
  }

  return {
    async list(userId) {
      const rows = await db
        .select()
        .from(portalAccounts)
        .where(eq(portalAccounts.userId, userId))
        .orderBy(asc(portalAccounts.createdAt), asc(portalAccounts.id));
      return rows.map(toAccount);
    },

    async get(userId, id) {
      const [row] = await db.select().from(portalAccounts).where(own(userId, id));
      return row ? toAccount(row) : null;
    },

    async create(userId, account) {
      const [row] = await db
        .insert(portalAccounts)
        .values({ ...account, userId })
        .returning();
      if (!row) throw new Error('portal account not stored');
      return toAccount(row);
    },

    setLabel: (userId, id, label) => update(userId, id, { label }),

    replaceCredentials: (userId, id, credentials) =>
      update(userId, id, {
        ...credentials,
        sessionSealed: null,
        status: 'pending',
        attentionReason: null,
        statusMessage: null,
        lastVerifiedAt: null,
      }),

    async delete(userId, id) {
      const deleted = await db
        .delete(portalAccounts)
        .where(own(userId, id))
        .returning({ id: portalAccounts.id });
      return deleted.length > 0;
    },

    async markTestRequested(userId, id, at) {
      await db
        .update(portalAccounts)
        .set({ testRequestedAt: at.toISOString() })
        .where(own(userId, id));
    },

    async secrets(userId, id) {
      const [row] = await db
        .select({
          credentialsSealed: portalAccounts.credentialsSealed,
          sessionSealed: portalAccounts.sessionSealed,
        })
        .from(portalAccounts)
        .where(own(userId, id));
      return row ?? null;
    },

    async recordSignIn(userId, id, credentialsSealed, outcome) {
      const updated = await db
        .update(portalAccounts)
        .set({ ...outcome, updatedAt: now() })
        .where(and(own(userId, id), eq(portalAccounts.credentialsSealed, credentialsSealed)))
        .returning({ id: portalAccounts.id });
      return updated.length > 0;
    },
  };
}
