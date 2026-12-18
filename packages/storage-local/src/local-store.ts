import {
  type AppendResult,
  compareEventsChronologically,
  createExport,
  type DomainContext,
  DomainError,
  type EditorialEvent,
  EditorialEventSchema,
  type ImportSummary,
  isManualEvent,
  type Manuscript,
  ManuscriptSchema,
  EntityNotFoundError,
  type PaperTrackData,
  type PaperTrackExport,
  type PaperTrackStore,
  parseExport,
  parseWith,
  type Submission,
  SubmissionSchema,
  systemContext,
  type TrackingSnapshot,
  TrackingSnapshotSchema,
} from '@papertrack/domain';
import { DEFAULT_DATABASE_NAME, PaperTrackDatabase } from './database.ts';

export interface LocalStoreOptions {
  /** IndexedDB database name. Defaults to `papertrack`. */
  databaseName?: string;
  /** Clock and id source (used for export timestamps). */
  context?: DomainContext;
}

export interface LocalStore extends PaperTrackStore {
  readonly database: PaperTrackDatabase;
  /** Close the underlying IndexedDB connection. */
  close(): void;
}

const byUpdatedAtDesc = (a: { updatedAt: string }, b: { updatedAt: string }) =>
  b.updatedAt.localeCompare(a.updatedAt);

const byObservedAtAsc = (a: TrackingSnapshot, b: TrackingSnapshot) =>
  a.observedAt.localeCompare(b.observedAt) || a.id.localeCompare(b.id);

/** Create a {@link PaperTrackStore} persisted in the browser's IndexedDB. */
export function createLocalStore(options: LocalStoreOptions = {}): LocalStore {
  const db = new PaperTrackDatabase(options.databaseName ?? DEFAULT_DATABASE_NAME);
  const ctx = options.context ?? systemContext;

  async function requireManuscript(id: string): Promise<void> {
    if ((await db.manuscripts.get(id)) === undefined) {
      throw new EntityNotFoundError('Manuscript', id);
    }
  }

  async function requireSubmission(id: string): Promise<void> {
    if ((await db.submissions.get(id)) === undefined) {
      throw new EntityNotFoundError('Submission', id);
    }
  }

  /** Delete submissions and everything that hangs from them. Call inside a transaction. */
  async function deleteSubmissionsCascade(submissionIds: string[]): Promise<void> {
    if (submissionIds.length === 0) return;
    await db.events.where('submissionId').anyOf(submissionIds).delete();
    await db.snapshots.where('submissionId').anyOf(submissionIds).delete();
    await db.submissions.bulkDelete(submissionIds);
  }

  const allTables = [db.manuscripts, db.submissions, db.events, db.snapshots];

  async function readAll(): Promise<PaperTrackData> {
    return db.transaction('r', allTables, async () => ({
      manuscripts: (await db.manuscripts.toArray()).sort(byUpdatedAtDesc),
      submissions: (await db.submissions.toArray()).sort(byUpdatedAtDesc),
      events: (await db.events.toArray()).sort(compareEventsChronologically),
      snapshots: (await db.snapshots.toArray()).sort(byObservedAtAsc),
    }));
  }

  return {
    database: db,

    close: () => db.close(),

    manuscripts: {
      list: async () => (await db.manuscripts.toArray()).sort(byUpdatedAtDesc),

      get: (id) => db.manuscripts.get(id),

      put: async (manuscript: Manuscript) => {
        await db.manuscripts.put(parseWith(ManuscriptSchema, manuscript, 'Invalid manuscript'));
      },

      delete: (id) =>
        db.transaction('rw', allTables, async () => {
          const submissionIds = (await db.submissions
            .where('manuscriptId')
            .equals(id)
            .primaryKeys()) as string[];
          await deleteSubmissionsCascade(submissionIds);
          await db.manuscripts.delete(id);
        }),
    },

    submissions: {
      list: async () => (await db.submissions.toArray()).sort(byUpdatedAtDesc),

      listByManuscript: async (manuscriptId) =>
        (await db.submissions.where('manuscriptId').equals(manuscriptId).toArray()).sort(
          byUpdatedAtDesc,
        ),

      get: (id) => db.submissions.get(id),

      put: (submission: Submission) =>
        db.transaction('rw', db.manuscripts, db.submissions, async () => {
          const valid = parseWith(SubmissionSchema, submission, 'Invalid submission');
          await requireManuscript(valid.manuscriptId);
          await db.submissions.put(valid);
        }),

      putTracked: ({ manuscript, submission }) =>
        db.transaction('rw', db.manuscripts, db.submissions, async () => {
          if (manuscript !== null) {
            await db.manuscripts.put(parseWith(ManuscriptSchema, manuscript, 'Invalid manuscript'));
          }
          const valid = parseWith(SubmissionSchema, submission, 'Invalid submission');
          await requireManuscript(valid.manuscriptId);
          await db.submissions.put(valid);
        }),
      delete: (id) => db.transaction('rw', allTables, () => deleteSubmissionsCascade([id])),
    },

    events: {
      list: async () => (await db.events.toArray()).sort(compareEventsChronologically),

      listBySubmission: async (submissionId) =>
        (await db.events.where('submissionId').equals(submissionId).toArray()).sort(
          compareEventsChronologically,
        ),

      append: (event: EditorialEvent) =>
        db.transaction(
          'rw',
          db.submissions,
          db.events,
          async (): Promise<AppendResult<EditorialEvent>> => {
            const valid = parseWith(EditorialEventSchema, event, 'Invalid editorial event');
            await requireSubmission(valid.submissionId);
            const existing = await db.events
              .where('idempotencyKey')
              .equals(valid.idempotencyKey)
              .first();
            if (existing) {
              return { inserted: false, record: existing };
            }
            await db.events.add(valid);
            return { inserted: true, record: valid };
          },
        ),

      deleteManual: (id) =>
        db.transaction('rw', db.events, async () => {
          const event = await db.events.get(id);
          if (!event) {
            throw new EntityNotFoundError('Editorial event', id);
          }
          if (!isManualEvent(event)) {
            throw new DomainError('Only manually entered events can be deleted');
          }
          await db.events.delete(id);
        }),
    },

    snapshots: {
      list: async () => (await db.snapshots.toArray()).sort(byObservedAtAsc),

      listBySubmission: async (submissionId) =>
        (await db.snapshots.where('submissionId').equals(submissionId).toArray()).sort(
          byObservedAtAsc,
        ),

      append: (snapshot: TrackingSnapshot) =>
        db.transaction('rw', db.submissions, db.snapshots, async () => {
          const valid = parseWith(TrackingSnapshotSchema, snapshot, 'Invalid tracking snapshot');
          await requireSubmission(valid.submissionId);
          await db.snapshots.add(valid);
        }),
    },

    recordObservation: ({ submission, manuscript, events, snapshot }) =>
      db.transaction('rw', allTables, async () => {
        if (manuscript) {
          await db.manuscripts.put(parseWith(ManuscriptSchema, manuscript, 'Invalid manuscript'));
        }
        if (submission) {
          await db.submissions.put(parseWith(SubmissionSchema, submission, 'Invalid submission'));
        }
        const validSnapshot = parseWith(
          TrackingSnapshotSchema,
          snapshot,
          'Invalid tracking snapshot',
        );
        await requireSubmission(validSnapshot.submissionId);
        let insertedEvents = 0;
        for (const event of events) {
          const valid = parseWith(EditorialEventSchema, event, 'Invalid editorial event');
          if (valid.submissionId !== validSnapshot.submissionId) {
            throw new DomainError('An observation can only change one submission');
          }
          const existing = await db.events
            .where('idempotencyKey')
            .equals(valid.idempotencyKey)
            .count();
          if (existing === 0) {
            await db.events.add(valid);
            insertedEvents += 1;
          }
        }
        await db.snapshots.add(validSnapshot);
        return { insertedEvents };
      }),

    exportData: async (): Promise<PaperTrackExport> => createExport(await readAll(), ctx),

    importData: async (data: PaperTrackData): Promise<ImportSummary> => {
      // Validate shape and referential integrity before touching stored data.
      const valid = parseExport(createExport(data, ctx)).data;
      await db.transaction('rw', allTables, async () => {
        await Promise.all(allTables.map((table) => table.clear()));
        await db.manuscripts.bulkAdd(valid.manuscripts);
        await db.submissions.bulkAdd(valid.submissions);
        await db.events.bulkAdd(valid.events);
        await db.snapshots.bulkAdd(valid.snapshots);
      });
      return {
        manuscripts: valid.manuscripts.length,
        submissions: valid.submissions.length,
        events: valid.events.length,
        snapshots: valid.snapshots.length,
      };
    },

    clear: () =>
      db.transaction('rw', allTables, async () => {
        await Promise.all(allTables.map((table) => table.clear()));
      }),
  };
}
