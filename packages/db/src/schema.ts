import { sql } from 'drizzle-orm';
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * PostgreSQL schema. Entities mirror @papertrack/domain; every user-owned row
 * carries `user_id`, and child rows reference their parent together with the
 * user (composite keys), so the database itself refuses cross-user links.
 * Deleting a user deletes everything they own.
 *
 * Date conventions: instants are `timestamptz`; values that may be a calendar
 * date or an instant (submittedAt, occurredAt) are kept as ISO text so a date
 * never shifts across time zones.
 */

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });

const versioned = {
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
  revision: integer('revision').notNull().default(0),
};

export const users = pgTable('users', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  /** ORCID iD, e.g. 0000-0002-1825-0097. */
  orcid: text('orcid').notNull().unique(),
  displayName: text('display_name'),
  createdAt: instant('created_at').notNull().defaultNow(),
  lastLoginAt: instant('last_login_at'),
});

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the session token; the token itself is never stored. */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: instant('created_at').notNull().defaultNow(),
    expiresAt: instant('expires_at').notNull(),
  },
  (table) => [
    index('sessions_user_idx').on(table.userId),
    index('sessions_expiry_idx').on(table.expiresAt),
  ],
);

export const manuscripts = pgTable(
  'manuscripts',
  {
    /** Chosen by the client; unique per user (primary key with user_id). */
    id: text('id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title'),
    shortTitle: text('short_title'),
    authors: jsonb('authors').$type<string[]>().notNull().default([]),
    doi: text('doi'),
    ...versioned,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    unique('manuscripts_user_id_key').on(table.userId, table.id),
  ],
);

export const submissions = pgTable(
  'submissions',
  {
    /** Chosen by the client; unique per user (primary key with user_id). */
    id: text('id').notNull(),
    userId: uuid('user_id').notNull(),
    manuscriptId: text('manuscript_id').notNull(),
    journalName: text('journal_name'),
    publisherId: text('publisher_id'),
    platformId: text('platform_id'),
    submissionReference: text('submission_reference'),
    submittedAt: text('submitted_at'),
    /**
     * Personal tracking link, sealed (@papertrack/vault, purpose
     * `tracking-url`): only the worker can read it.
     */
    trackingUrlSealed: text('tracking_url_sealed'),
    /** Host of the tracking link (not secret), to show where it points. */
    trackingUrlHost: text('tracking_url_host'),
    ...versioned,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    unique('submissions_user_id_key').on(table.userId, table.id),
    foreignKey({
      name: 'submissions_manuscript_fk',
      columns: [table.userId, table.manuscriptId],
      foreignColumns: [manuscripts.userId, manuscripts.id],
    }).onDelete('cascade'),
    index('submissions_manuscript_idx').on(table.manuscriptId),
  ],
);

export const editorialEvents = pgTable(
  'editorial_events',
  {
    /** Chosen by the client; unique per user (primary key with user_id). */
    id: text('id').notNull(),
    userId: uuid('user_id').notNull(),
    submissionId: text('submission_id').notNull(),
    eventType: text('event_type'),
    rawStatus: text('raw_status'),
    occurredAt: text('occurred_at'),
    observedAt: instant('observed_at').notNull(),
    sourceType: text('source_type').notNull(),
    sourceReference: text('source_reference'),
    confidence: text('confidence').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    note: text('note'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    unique('editorial_events_idempotency_key').on(table.userId, table.idempotencyKey),
    foreignKey({
      name: 'editorial_events_submission_fk',
      columns: [table.userId, table.submissionId],
      foreignColumns: [submissions.userId, submissions.id],
    }).onDelete('cascade'),
    index('editorial_events_submission_idx').on(table.submissionId),
  ],
);

export const trackingSnapshots = pgTable(
  'tracking_snapshots',
  {
    /** Chosen by the client; unique per user (primary key with user_id). */
    id: text('id').notNull(),
    userId: uuid('user_id').notNull(),
    submissionId: text('submission_id').notNull(),
    connectorId: text('connector_id').notNull(),
    observedAt: instant('observed_at').notNull(),
    rawStatus: text('raw_status'),
    normalizedStatus: text('normalized_status'),
    sourceType: text('source_type').notNull(),
    confidence: text('confidence').notNull(),
    evidence: jsonb('evidence').$type<Record<string, string>>().notNull().default({}),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    foreignKey({
      name: 'tracking_snapshots_submission_fk',
      columns: [table.userId, table.submissionId],
      foreignColumns: [submissions.userId, submissions.id],
    }).onDelete('cascade'),
    index('tracking_snapshots_submission_idx').on(table.submissionId, table.observedAt),
  ],
);

/**
 * Automatic checks of a submission by the worker: when it was last checked,
 * the last error (if any) and when to check next. Rows are created on the
 * first check; a submission without a row is due.
 */
export const submissionChecks = pgTable(
  'submission_checks',
  {
    userId: uuid('user_id').notNull(),
    submissionId: text('submission_id').notNull(),
    nextCheckAt: instant('next_check_at').notNull().defaultNow(),
    lastCheckedAt: instant('last_checked_at'),
    lastSuccessAt: instant('last_success_at'),
    /** ConnectorError code of the last failed check, `null` after a success. */
    lastErrorCode: text('last_error_code'),
    lastErrorMessage: text('last_error_message'),
    /** Consecutive failures, for backing off. */
    failures: integer('failures').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.submissionId] }),
    foreignKey({
      name: 'submission_checks_submission_fk',
      columns: [table.userId, table.submissionId],
      foreignColumns: [submissions.userId, submissions.id],
    }).onDelete('cascade'),
    index('submission_checks_next_idx').on(table.nextCheckAt),
  ],
);

/**
 * Accounts of submission portals that require signing in (ADR 0002). The
 * credentials and the portal session are sealed: the api can write them but
 * only the worker can read them. Deleting the account (or the user) deletes
 * them.
 */
export const portalAccounts = pgTable(
  'portal_accounts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Portal catalogue id (@papertrack/domain PORTALS). */
    portalId: text('portal_id').notNull(),
    /** Address of the portal site, for portals with a site per journal. */
    siteUrl: text('site_url'),
    label: text('label'),
    /** Masked username, to tell accounts apart. */
    usernameHint: text('username_hint').notNull(),
    /** Sealed JSON `{ username, password }` (purpose `portal-credentials`). */
    credentialsSealed: text('credentials_sealed').notNull(),
    /** Sealed portal session (purpose `portal-session`), kept by the worker. */
    sessionSealed: text('session_sealed'),
    status: text('status').notNull().default('pending'),
    attentionReason: text('attention_reason'),
    statusMessage: text('status_message'),
    lastVerifiedAt: instant('last_verified_at'),
    /** When the user last asked to test the sign-in (rate limit). */
    testRequestedAt: instant('test_requested_at'),
    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [index('portal_accounts_user_idx').on(table.userId)],
);
