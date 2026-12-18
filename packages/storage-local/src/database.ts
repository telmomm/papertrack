import { Dexie, type EntityTable } from 'dexie';
import type { EditorialEvent, Manuscript, Submission, TrackingSnapshot } from '@papertrack/domain';

export const DEFAULT_DATABASE_NAME = 'papertrack';

/**
 * Versioned IndexedDB schema ("local migrations").
 *
 * Rules:
 * - Never edit or remove a published version; append a new one.
 * - A version only lists the tables whose indexes change; Dexie carries the rest over.
 * - Use `upgrade` to transform existing records when the entity shape changes.
 *
 * Index syntax: first entry is the primary key, `&` marks a unique index.
 * See https://dexie.org/docs/Version/Version.stores()
 */
export const MIGRATIONS: readonly {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: import('dexie').Transaction) => Promise<void>;
}[] = [
  {
    version: 1,
    stores: {
      manuscripts: 'id, updatedAt',
      submissions: 'id, manuscriptId, updatedAt',
      events: 'id, submissionId, &idempotencyKey',
      snapshots: 'id, submissionId, observedAt',
    },
  },
  {
    // Submissions gain `trackingUrl`; manuscript title and journal name become optional.
    version: 2,
    stores: {},
    upgrade: (tx) =>
      tx
        .table('submissions')
        .toCollection()
        .modify((submission: Record<string, unknown>) => {
          submission.trackingUrl ??= null;
        })
        .then(() => undefined),
  },
];

export const SCHEMA_VERSION = Math.max(...MIGRATIONS.map((migration) => migration.version));

export class PaperTrackDatabase extends Dexie {
  manuscripts!: EntityTable<Manuscript, 'id'>;
  submissions!: EntityTable<Submission, 'id'>;
  events!: EntityTable<EditorialEvent, 'id'>;
  snapshots!: EntityTable<TrackingSnapshot, 'id'>;

  constructor(name: string = DEFAULT_DATABASE_NAME) {
    super(name);
    for (const migration of MIGRATIONS) {
      const version = this.version(migration.version).stores(migration.stores);
      if (migration.upgrade) {
        version.upgrade(migration.upgrade);
      }
    }
  }
}
