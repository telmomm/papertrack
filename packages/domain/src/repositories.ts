import type { PaperTrackData, PaperTrackExport } from './export-format.ts';
import type { EditorialEvent, Manuscript, Submission, TrackingSnapshot } from './schemas.ts';
import type { TrackedSubmission } from './submission.ts';

/**
 * Persistence ports. The domain defines what it needs; storage packages
 * (IndexedDB in the browser, PostgreSQL on the server) implement it. Implementations must validate
 * entities on write and keep the documented semantics.
 */

export interface ManuscriptRepository {
  /** All manuscripts, most recently updated first. */
  list(): Promise<Manuscript[]>;
  get(id: string): Promise<Manuscript | undefined>;
  /** Insert or replace. */
  put(manuscript: Manuscript): Promise<void>;
  /** Delete a manuscript and, atomically, all of its submissions, events and snapshots. */
  delete(id: string): Promise<void>;
}

export interface SubmissionRepository {
  /** All submissions, most recently updated first. */
  list(): Promise<Submission[]>;
  listByManuscript(manuscriptId: string): Promise<Submission[]>;
  get(id: string): Promise<Submission | undefined>;
  /** Insert or replace. Throws `EntityNotFoundError` if the manuscript does not exist. */
  put(submission: Submission): Promise<void>;
  /** Store a newly tracked submission and its implicit manuscript (if any), atomically. */
  putTracked(tracked: TrackedSubmission): Promise<void>;
  /** Delete a submission and, atomically, its events and snapshots. */
  delete(id: string): Promise<void>;
}

export interface AppendResult<T> {
  /** `false` when an equivalent record already existed (idempotent append). */
  inserted: boolean;
  /** The stored record: the new one, or the pre-existing equivalent. */
  record: T;
}

/** Editorial events are append-only: they are never updated. */
export interface EditorialEventRepository {
  list(): Promise<EditorialEvent[]>;
  /** Events of a submission in chronological order. */
  listBySubmission(submissionId: string): Promise<EditorialEvent[]>;
  /**
   * Store an event unless one with the same idempotency key exists.
   * Throws `EntityNotFoundError` if the submission does not exist.
   */
  append(event: EditorialEvent): Promise<AppendResult<EditorialEvent>>;
  /**
   * Remove an event the user entered by hand (e.g. a typo). Events observed
   * from automated sources cannot be deleted individually.
   */
  deleteManual(id: string): Promise<void>;
}

/** Tracking snapshots are append-only observations. */
export interface TrackingSnapshotRepository {
  list(): Promise<TrackingSnapshot[]>;
  /** Snapshots of a submission, oldest first. */
  listBySubmission(submissionId: string): Promise<TrackingSnapshot[]>;
  /** Throws `EntityNotFoundError` if the submission does not exist. */
  append(snapshot: TrackingSnapshot): Promise<void>;
}

export interface ImportSummary {
  manuscripts: number;
  submissions: number;
  events: number;
  snapshots: number;
}

/** What a tracking observation changes, applied as one unit. */
export interface ObservationRecord {
  submission: Submission | null;
  manuscript: Manuscript | null;
  /** Appended idempotently. */
  events: EditorialEvent[];
  snapshot: TrackingSnapshot;
}

/** Everything the app needs from a data store. */
export interface PaperTrackStore {
  readonly manuscripts: ManuscriptRepository;
  readonly submissions: SubmissionRepository;
  readonly events: EditorialEventRepository;
  readonly snapshots: TrackingSnapshotRepository;

  /**
   * Store a tracking observation atomically: updated submission/manuscript,
   * new events (duplicates skipped) and the snapshot. Returns how many events
   * were new.
   */
  recordObservation(observation: ObservationRecord): Promise<{ insertedEvents: number }>;
  /** Snapshot of all data in the documented export format. */
  exportData(): Promise<PaperTrackExport>;
  /**
   * Replace all stored data with the content of a validated export, atomically:
   * if anything fails, existing data is left untouched.
   */
  importData(data: PaperTrackData): Promise<ImportSummary>;
  /** Permanently delete all data in this store. */
  clear(): Promise<void>;
}
