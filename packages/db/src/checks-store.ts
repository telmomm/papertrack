import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { Database } from './client.ts';
import { submissionChecks, submissions } from './schema.ts';

export interface SubmissionCheck {
  /** ISO instants. */
  nextCheckAt: string;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  failures: number;
}

export interface DueCheck {
  userId: string;
  submissionId: string;
}

export interface ChecksStore {
  /**
   * Submissions with a tracking link from one of `publisherIds` whose next
   * check is due (or that were never checked), oldest first.
   */
  due(input: { now: Date; publisherIds: readonly string[]; limit: number }): Promise<DueCheck[]>;
  get(userId: string, submissionId: string): Promise<SubmissionCheck | null>;
  /** Store the state after a check (or a decision not to check). */
  save(userId: string, submissionId: string, check: SubmissionCheck): Promise<void>;
}

const iso = (value: string | null) => (value === null ? null : new Date(value).toISOString());

export function createChecksStore(db: Database): ChecksStore {
  return {
    async due({ now, publisherIds, limit }) {
      if (publisherIds.length === 0) return [];
      return db
        .select({ userId: submissions.userId, submissionId: submissions.id })
        .from(submissions)
        .leftJoin(
          submissionChecks,
          and(
            eq(submissionChecks.userId, submissions.userId),
            eq(submissionChecks.submissionId, submissions.id),
          ),
        )
        .where(
          and(
            isNotNull(submissions.trackingUrlSealed),
            inArray(submissions.publisherId, [...publisherIds]),
            or(
              isNull(submissionChecks.nextCheckAt),
              lte(submissionChecks.nextCheckAt, now.toISOString()),
            ),
          ),
        )
        .orderBy(asc(sql`coalesce(${submissionChecks.nextCheckAt}, '-infinity')`))
        .limit(limit);
    },

    async get(userId, submissionId) {
      const [row] = await db
        .select()
        .from(submissionChecks)
        .where(
          and(eq(submissionChecks.userId, userId), eq(submissionChecks.submissionId, submissionId)),
        );
      if (!row) return null;
      return {
        nextCheckAt: new Date(row.nextCheckAt).toISOString(),
        lastCheckedAt: iso(row.lastCheckedAt),
        lastSuccessAt: iso(row.lastSuccessAt),
        lastErrorCode: row.lastErrorCode,
        lastErrorMessage: row.lastErrorMessage,
        failures: row.failures,
      };
    },

    async save(userId, submissionId, check) {
      const values = { ...check };
      await db
        .insert(submissionChecks)
        .values({ userId, submissionId, ...values })
        .onConflictDoUpdate({
          target: [submissionChecks.userId, submissionChecks.submissionId],
          set: values,
        });
    },
  };
}
