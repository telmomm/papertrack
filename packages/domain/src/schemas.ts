import { z } from 'zod';
import { parseHttpsUrl } from './publishers.ts';
import { CONFIDENCE_LEVELS, NORMALIZED_EVENT_TYPES, SOURCE_TYPES } from './vocabulary.ts';

/**
 * Zod schemas for every persisted entity. They are the single source of truth
 * for the shape of the data: TypeScript types are inferred from them, and the
 * storage layer and the JSON import validate against them.
 *
 * Conventions:
 * - Instants are UTC ISO 8601 strings with a `Z` suffix (`2026-01-31T09:30:00.000Z`).
 * - Dates reported by portals or entered by users may be day precision (`2026-01-31`).
 * - Unknown values are `null`, never `0` or an empty string.
 */

export const IdSchema = z.string().trim().min(1).max(100);

/** A UTC instant. */
export const InstantSchema = z.iso.datetime();

/** A calendar date or a UTC instant. */
export const DateOrInstantSchema = z.union([z.iso.date(), z.iso.datetime()]);

export const NormalizedEventTypeSchema = z.enum(NORMALIZED_EVENT_TYPES);
export const SourceTypeSchema = z.enum(SOURCE_TYPES);
export const ConfidenceSchema = z.enum(CONFIDENCE_LEVELS);

/** Optional free text: trimmed, and an empty string becomes `null`. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value === '' ? null : value));

const requiredText = (max: number) => z.string().trim().min(1, 'This field is required.').max(max);

/**
 * A personal tracking link. It may act as an access credential: store it, but
 * never log it or show it in full.
 */
export const TrackingUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    const url = parseHttpsUrl(value);
    return url !== null && url.username === '' && url.password === '';
  }, 'Enter a valid https:// link.');

/** Fields shared by every mutable entity (used for future sync conflict resolution). */
const versioned = {
  createdAt: InstantSchema,
  updatedAt: InstantSchema,
  /** Incremented on every change. */
  revision: z.number().int().nonnegative(),
};

export const ManuscriptSchema = z.object({
  id: IdSchema,
  /** Optional: a manuscript can be created implicitly when a submission is tracked. */
  title: optionalText(500),
  shortTitle: optionalText(120),
  /** Only the author names the user chooses to record. */
  authors: z.array(requiredText(200)).max(200),
  doi: optionalText(200),
  ...versioned,
});
export type Manuscript = z.infer<typeof ManuscriptSchema>;

export const SubmissionSchema = z.object({
  id: IdSchema,
  manuscriptId: IdSchema,
  /** Optional: may be unknown when tracking starts from a link or a portal account. */
  journalName: optionalText(300),
  /** Identifier of the publisher (e.g. `elsevier`), when known. */
  publisherId: optionalText(100),
  /** Identifier of the submission platform (e.g. `editorial-manager`), when known. */
  platformId: optionalText(100),
  /** Manuscript number assigned by the journal, e.g. `JBI-D-26-00123`. */
  submissionReference: optionalText(200),
  submittedAt: DateOrInstantSchema.nullable(),
  /** Personal tracking link (e.g. Elsevier "Track your submission"). Sensitive. */
  trackingUrl: TrackingUrlSchema.nullable(),
  ...versioned,
});
export type Submission = z.infer<typeof SubmissionSchema>;

export const JsonValueSchema = z.json();

export const EditorialEventSchema = z
  .object({
    id: IdSchema,
    submissionId: IdSchema,
    /** Normalized type; `null` when no reliable mapping exists. */
    eventType: NormalizedEventTypeSchema.nullable(),
    /** Original wording from the source, always preserved when available. */
    rawStatus: optionalText(500),
    /** When the event happened, according to the source (if it says). */
    occurredAt: DateOrInstantSchema.nullable(),
    /** When PaperTrack observed or recorded it. */
    observedAt: InstantSchema,
    sourceType: SourceTypeSchema,
    /** Connector id or other pointer to where the data came from. */
    sourceReference: optionalText(500),
    confidence: ConfidenceSchema,
    /** Stable key used to avoid duplicate events across repeated syncs. */
    idempotencyKey: requiredText(2000),
    note: optionalText(5000),
    metadata: z.record(z.string(), JsonValueSchema),
  })
  .refine((event) => event.eventType !== null || event.rawStatus !== null, {
    message: 'an event needs a normalized type, a raw status, or both',
    path: ['eventType'],
  });
export type EditorialEvent = z.infer<typeof EditorialEventSchema>;

export const TrackingSnapshotSchema = z.object({
  id: IdSchema,
  submissionId: IdSchema,
  connectorId: requiredText(100),
  observedAt: InstantSchema,
  rawStatus: optionalText(500),
  normalizedStatus: NormalizedEventTypeSchema.nullable(),
  sourceType: SourceTypeSchema,
  confidence: ConfidenceSchema,
  /** Minimal structured evidence (never full HTML, never tokens). */
  evidence: z.record(z.string(), z.string().max(2000)),
});
export type TrackingSnapshot = z.infer<typeof TrackingSnapshotSchema>;
