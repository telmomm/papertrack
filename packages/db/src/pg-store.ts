import {
  type AppendResult,
  compareEventsChronologically,
  type Confidence,
  createExport,
  type DomainContext,
  DomainError,
  type EditorialEvent,
  EditorialEventSchema,
  EntityNotFoundError,
  type ImportSummary,
  isManualEvent,
  type Manuscript,
  ManuscriptSchema,
  type NormalizedEventType,
  type PaperTrackData,
  type PaperTrackStore,
  parseExport,
  parseWith,
  type SourceType,
  type Submission,
  SubmissionSchema,
  systemContext,
  isRedactedTrackingUrl,
  linkHost,
  type TrackingSnapshot,
  TrackingSnapshotSchema,
} from '@papertrack/domain';
import type { SealContext, Sealer, Vault } from '@papertrack/vault';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Database } from './client.ts';
import { editorialEvents, manuscripts, submissions, trackingSnapshots } from './schema.ts';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Transaction;

/** PostgreSQL returns `2026-01-01 00:00:00+00`; the domain uses ISO with `Z`. */
const iso = (value: string) => new Date(value).toISOString();

/** Rows per INSERT when importing (well below PostgreSQL's parameter limit). */
const CHUNK = 500;

function chunks<T>(items: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) result.push(items.slice(i, i + CHUNK));
  return result;
}

type ManuscriptRow = typeof manuscripts.$inferSelect;
type SubmissionRow = typeof submissions.$inferSelect;
type EventRow = typeof editorialEvents.$inferSelect;
type SnapshotRow = typeof trackingSnapshots.$inferSelect;

const toManuscript = (row: ManuscriptRow): Manuscript => ({
  id: row.id,
  title: row.title,
  shortTitle: row.shortTitle,
  authors: row.authors,
  doi: row.doi,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
  revision: row.revision,
});

const toEvent = (row: EventRow): EditorialEvent => ({
  id: row.id,
  submissionId: row.submissionId,
  eventType: row.eventType as NormalizedEventType | null,
  rawStatus: row.rawStatus,
  occurredAt: row.occurredAt,
  observedAt: iso(row.observedAt),
  sourceType: row.sourceType as SourceType,
  sourceReference: row.sourceReference,
  confidence: row.confidence as Confidence,
  idempotencyKey: row.idempotencyKey,
  note: row.note,
  metadata: row.metadata as EditorialEvent['metadata'],
});

const toSnapshot = (row: SnapshotRow): TrackingSnapshot => ({
  id: row.id,
  submissionId: row.submissionId,
  connectorId: row.connectorId,
  observedAt: iso(row.observedAt),
  rawStatus: row.rawStatus,
  normalizedStatus: row.normalizedStatus as NormalizedEventType | null,
  sourceType: row.sourceType as SourceType,
  confidence: row.confidence as Confidence,
  evidence: row.evidence,
});

export interface PgStoreOptions {
  /**
   * Seals tracking links. With the whole {@link Vault} (the worker) links are
   * read back in clear; with only a {@link Sealer} (the api) they are read
   * back redacted to their site (`https://host/`), see `redactTrackingUrl`.
   */
  vault: Sealer | Vault;
  ctx?: DomainContext;
}

const canOpen = (vault: Sealer | Vault): vault is Vault => 'open' in vault;

interface StoredLink {
  trackingUrlSealed: string | null;
  trackingUrlHost: string | null;
}

/**
 * {@link PaperTrackStore} over PostgreSQL for one user. Every query is scoped
 * to `userId`; the database also refuses links between users' rows. Tracking
 * links are stored sealed (ADR 0002).
 */
export function createPgStore(
  db: Database,
  userId: string,
  { vault, ctx = systemContext }: PgStoreOptions,
): PaperTrackStore {
  const opener = canOpen(vault) ? vault : null;
  const linkContext = (submissionId: string): SealContext => ({
    purpose: 'tracking-url',
    userId,
    recordId: submissionId,
  });

  function toSubmission(row: SubmissionRow): Submission {
    let trackingUrl: string | null = null;
    if (row.trackingUrlSealed !== null) {
      trackingUrl = opener
        ? opener.open(row.trackingUrlSealed, linkContext(row.id))
        : `https://${row.trackingUrlHost ?? 'unknown.invalid'}/`;
    }
    return {
      id: row.id,
      manuscriptId: row.manuscriptId,
      journalName: row.journalName,
      publisherId: row.publisherId,
      platformId: row.platformId,
      submissionReference: row.submissionReference,
      submittedAt: row.submittedAt,
      trackingUrl,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      revision: row.revision,
    };
  }

  /** Whether `url` is the link already stored (as the api or the worker sees it). */
  function sameLink(submissionId: string, url: string, stored: StoredLink): boolean {
    if (stored.trackingUrlSealed === null) return false;
    if (isRedactedTrackingUrl(url)) return linkHost(url) === stored.trackingUrlHost;
    if (!opener) return false;
    try {
      return opener.open(stored.trackingUrlSealed, linkContext(submissionId)) === url;
    } catch {
      return false;
    }
  }

  /** Columns for a link: the stored sealed value when unchanged, else a new one. */
  function linkColumns(
    submissionId: string,
    url: string | null,
    stored: StoredLink | undefined,
  ): StoredLink {
    if (url === null) return { trackingUrlSealed: null, trackingUrlHost: null };
    if (stored && sameLink(submissionId, url, stored)) return stored;
    return {
      trackingUrlSealed: vault.seal(url, linkContext(submissionId)),
      trackingUrlHost: linkHost(url)?.toLowerCase() ?? null,
    };
  }

  async function storedLinks(ex: Executor, id?: string): Promise<Map<string, StoredLink>> {
    const rows = await ex
      .select({
        id: submissions.id,
        trackingUrlSealed: submissions.trackingUrlSealed,
        trackingUrlHost: submissions.trackingUrlHost,
      })
      .from(submissions)
      .where(id === undefined ? eq(submissions.userId, userId) : own.submission(id));
    return new Map(rows.map(({ id: key, ...link }) => [key, link]));
  }

  const own = {
    manuscript: (id: string) => and(eq(manuscripts.userId, userId), eq(manuscripts.id, id)),
    submission: (id: string) => and(eq(submissions.userId, userId), eq(submissions.id, id)),
  };

  async function requireManuscript(ex: Executor, id: string) {
    const [row] = await ex
      .select({ id: manuscripts.id })
      .from(manuscripts)
      .where(own.manuscript(id));
    if (!row) throw new EntityNotFoundError('Manuscript', id);
  }

  async function requireSubmission(ex: Executor, id: string) {
    const [row] = await ex
      .select({ id: submissions.id })
      .from(submissions)
      .where(own.submission(id));
    if (!row) throw new EntityNotFoundError('Submission', id);
  }

  async function putManuscript(ex: Executor, input: Manuscript) {
    const { id, ...fields } = parseWith(ManuscriptSchema, input, 'Invalid manuscript');
    await ex
      .insert(manuscripts)
      .values({ id, userId, ...fields })
      .onConflictDoUpdate({ target: [manuscripts.userId, manuscripts.id], set: fields });
  }

  async function putSubmission(ex: Executor, input: Submission) {
    const { id, trackingUrl, ...rest } = parseWith(SubmissionSchema, input, 'Invalid submission');
    await requireManuscript(ex, rest.manuscriptId);
    const fields = {
      ...rest,
      ...linkColumns(id, trackingUrl, (await storedLinks(ex, id)).get(id)),
    };
    await ex
      .insert(submissions)
      .values({ id, userId, ...fields })
      .onConflictDoUpdate({ target: [submissions.userId, submissions.id], set: fields });
  }

  async function findEventByKey(ex: Executor, key: string) {
    const [row] = await ex
      .select()
      .from(editorialEvents)
      .where(and(eq(editorialEvents.userId, userId), eq(editorialEvents.idempotencyKey, key)));
    return row ? toEvent(row) : undefined;
  }

  /** Insert unless the idempotency key exists. Submission must be checked by the caller. */
  async function appendEvent(
    ex: Executor,
    event: EditorialEvent,
  ): Promise<AppendResult<EditorialEvent>> {
    const inserted = await ex
      .insert(editorialEvents)
      .values({ ...event, userId })
      .onConflictDoNothing({ target: [editorialEvents.userId, editorialEvents.idempotencyKey] })
      .returning({ id: editorialEvents.id });
    if (inserted.length > 0) return { inserted: true, record: event };
    const existing = await findEventByKey(ex, event.idempotencyKey);
    if (!existing) throw new DomainError('Event could not be stored');
    return { inserted: false, record: existing };
  }

  async function readAll(ex: Executor): Promise<PaperTrackData> {
    const [m, s, e, t] = await Promise.all([
      ex
        .select()
        .from(manuscripts)
        .where(eq(manuscripts.userId, userId))
        .orderBy(desc(manuscripts.updatedAt), asc(manuscripts.id)),
      ex
        .select()
        .from(submissions)
        .where(eq(submissions.userId, userId))
        .orderBy(desc(submissions.updatedAt), asc(submissions.id)),
      ex.select().from(editorialEvents).where(eq(editorialEvents.userId, userId)),
      ex
        .select()
        .from(trackingSnapshots)
        .where(eq(trackingSnapshots.userId, userId))
        .orderBy(asc(trackingSnapshots.observedAt), asc(trackingSnapshots.id)),
    ]);
    return {
      manuscripts: m.map(toManuscript),
      submissions: s.map(toSubmission),
      events: e.map(toEvent).sort(compareEventsChronologically),
      snapshots: t.map(toSnapshot),
    };
  }

  /** Deleting manuscripts cascades to everything else the user owns. */
  const clearAll = (ex: Executor) => ex.delete(manuscripts).where(eq(manuscripts.userId, userId));

  return {
    manuscripts: {
      list: async () => (await readAll(db)).manuscripts,

      async get(id) {
        const [row] = await db.select().from(manuscripts).where(own.manuscript(id));
        return row ? toManuscript(row) : undefined;
      },

      put: (manuscript) => putManuscript(db, manuscript),

      async delete(id) {
        await db.delete(manuscripts).where(own.manuscript(id));
      },
    },

    submissions: {
      list: async () =>
        (
          await db
            .select()
            .from(submissions)
            .where(eq(submissions.userId, userId))
            .orderBy(desc(submissions.updatedAt), asc(submissions.id))
        ).map(toSubmission),

      listByManuscript: async (manuscriptId) =>
        (
          await db
            .select()
            .from(submissions)
            .where(and(eq(submissions.userId, userId), eq(submissions.manuscriptId, manuscriptId)))
            .orderBy(desc(submissions.updatedAt), asc(submissions.id))
        ).map(toSubmission),

      async get(id) {
        const [row] = await db.select().from(submissions).where(own.submission(id));
        return row ? toSubmission(row) : undefined;
      },

      put: (submission) => db.transaction((tx) => putSubmission(tx, submission)),

      putTracked: ({ manuscript, submission }) =>
        db.transaction(async (tx) => {
          if (manuscript !== null) await putManuscript(tx, manuscript);
          await putSubmission(tx, submission);
        }),

      async delete(id) {
        await db.delete(submissions).where(own.submission(id));
      },
    },

    events: {
      list: async () =>
        (await db.select().from(editorialEvents).where(eq(editorialEvents.userId, userId)))
          .map(toEvent)
          .sort(compareEventsChronologically),

      listBySubmission: async (submissionId) =>
        (
          await db
            .select()
            .from(editorialEvents)
            .where(
              and(
                eq(editorialEvents.userId, userId),
                eq(editorialEvents.submissionId, submissionId),
              ),
            )
        )
          .map(toEvent)
          .sort(compareEventsChronologically),

      append: (input) =>
        db.transaction(async (tx) => {
          const event = parseWith(EditorialEventSchema, input, 'Invalid editorial event');
          await requireSubmission(tx, event.submissionId);
          return appendEvent(tx, event);
        }),

      deleteManual: (id) =>
        db.transaction(async (tx) => {
          const where = and(eq(editorialEvents.userId, userId), eq(editorialEvents.id, id));
          const [row] = await tx.select().from(editorialEvents).where(where);
          if (!row) throw new EntityNotFoundError('Editorial event', id);
          if (!isManualEvent(toEvent(row))) {
            throw new DomainError('Only manually entered events can be deleted');
          }
          await tx.delete(editorialEvents).where(where);
        }),
    },

    snapshots: {
      list: async () => (await readAll(db)).snapshots,

      listBySubmission: async (submissionId) =>
        (
          await db
            .select()
            .from(trackingSnapshots)
            .where(
              and(
                eq(trackingSnapshots.userId, userId),
                eq(trackingSnapshots.submissionId, submissionId),
              ),
            )
            .orderBy(asc(trackingSnapshots.observedAt), asc(trackingSnapshots.id))
        ).map(toSnapshot),

      append: (input) =>
        db.transaction(async (tx) => {
          const snapshot = parseWith(TrackingSnapshotSchema, input, 'Invalid tracking snapshot');
          await requireSubmission(tx, snapshot.submissionId);
          await tx.insert(trackingSnapshots).values({ ...snapshot, userId });
        }),
    },

    recordObservation: ({ submission, manuscript, events, snapshot }) =>
      db.transaction(async (tx) => {
        if (manuscript) await putManuscript(tx, manuscript);
        if (submission) await putSubmission(tx, submission);
        const validSnapshot = parseWith(
          TrackingSnapshotSchema,
          snapshot,
          'Invalid tracking snapshot',
        );
        await requireSubmission(tx, validSnapshot.submissionId);
        let insertedEvents = 0;
        for (const input of events) {
          const event = parseWith(EditorialEventSchema, input, 'Invalid editorial event');
          if (event.submissionId !== validSnapshot.submissionId) {
            throw new DomainError('An observation can only change one submission');
          }
          if ((await appendEvent(tx, event)).inserted) insertedEvents += 1;
        }
        await tx.insert(trackingSnapshots).values({ ...validSnapshot, userId });
        return { insertedEvents };
      }),

    exportData: async () => createExport(await readAll(db), ctx),

    async importData(data): Promise<ImportSummary> {
      // Validate shape and referential integrity before touching stored data.
      const valid = parseExport(createExport(data, ctx)).data;
      await db.transaction(async (tx) => {
        // Links come back redacted from an export of this account: keep the sealed ones.
        const links = await storedLinks(tx);
        await clearAll(tx);
        for (const rows of chunks(valid.manuscripts)) {
          await tx.insert(manuscripts).values(rows.map((row) => ({ ...row, userId })));
        }
        for (const rows of chunks(valid.submissions)) {
          await tx.insert(submissions).values(
            rows.map(({ trackingUrl, ...row }) => ({
              ...row,
              ...linkColumns(row.id, trackingUrl, links.get(row.id)),
              userId,
            })),
          );
        }
        for (const rows of chunks(valid.events)) {
          await tx.insert(editorialEvents).values(rows.map((row) => ({ ...row, userId })));
        }
        for (const rows of chunks(valid.snapshots)) {
          await tx.insert(trackingSnapshots).values(rows.map((row) => ({ ...row, userId })));
        }
      });
      return {
        manuscripts: valid.manuscripts.length,
        submissions: valid.submissions.length,
        events: valid.events.length,
        snapshots: valid.snapshots.length,
      };
    },

    async clear() {
      await clearAll(db);
    },
  };
}
