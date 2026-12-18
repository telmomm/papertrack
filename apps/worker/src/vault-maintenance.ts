import { type Database, schema } from '@papertrack/db';
import type { SealPurpose, Vault } from '@papertrack/vault';
import { and, eq, isNotNull, not, like, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

export interface ResealResult {
  /** Values sealed again with the current key. */
  resealed: number;
  /** Values that cannot be opened (their key is gone): they stay as they are. */
  unreadable: number;
}

interface SealedColumn {
  table: PgTable;
  column: PgColumn;
  userId: PgColumn;
  id: PgColumn;
  /** Property name of `column` in the table. */
  key: string;
  purpose: SealPurpose;
}

const { submissions, portalAccounts } = schema;

const SEALED_COLUMNS: SealedColumn[] = [
  {
    table: submissions,
    column: submissions.trackingUrlSealed,
    userId: submissions.userId,
    id: submissions.id,
    key: 'trackingUrlSealed',
    purpose: 'tracking-url',
  },
  {
    table: portalAccounts,
    column: portalAccounts.credentialsSealed,
    userId: portalAccounts.userId,
    id: portalAccounts.id,
    key: 'credentialsSealed',
    purpose: 'portal-credentials',
  },
  {
    table: portalAccounts,
    column: portalAccounts.sessionSealed,
    userId: portalAccounts.userId,
    id: portalAccounts.id,
    key: 'sessionSealed',
    purpose: 'portal-session',
  },
];

/**
 * After a key rotation, seal again (with the newest key) up to `limit` values
 * per column that were sealed with an older key. Run until nothing is left;
 * then the older keys can be removed.
 */
export async function resealOldValues(
  db: Database,
  vault: Vault,
  limit = 200,
): Promise<ResealResult> {
  const result: ResealResult = { resealed: 0, unreadable: 0 };
  const current = `pt1.${vault.keyId}.%`;

  for (const { table, column, userId, id, key, purpose } of SEALED_COLUMNS) {
    const rows = (await db
      .select({ userId, id, sealed: column })
      .from(table)
      .where(and(isNotNull(column), not(like(column, current))))
      .limit(limit)) as { userId: string; id: string; sealed: string }[];

    for (const row of rows) {
      const context = { purpose, userId: row.userId, recordId: row.id };
      let resealed: string;
      try {
        resealed = vault.seal(vault.open(row.sealed, context), context);
      } catch {
        result.unreadable += 1;
        continue;
      }
      // Only if nobody changed it meanwhile.
      const where: SQL | undefined = and(
        eq(userId, row.userId),
        eq(id, row.id),
        eq(column, row.sealed),
      );
      await db
        .update(table)
        .set({ [key]: resealed })
        .where(where);
      result.resealed += 1;
    }
  }
  return result;
}
