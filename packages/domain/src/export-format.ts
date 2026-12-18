import { z } from 'zod';
import { type DomainContext, nowIso, systemContext } from './context.ts';
import { DomainValidationError } from './errors.ts';
import { parseWith } from './parse.ts';
import {
  EditorialEventSchema,
  InstantSchema,
  ManuscriptSchema,
  SubmissionSchema,
  TrackingSnapshotSchema,
} from './schemas.ts';

/**
 * Documented JSON format used to export and import all local data.
 * See docs/data-model/export-format.md.
 */
export const EXPORT_FORMAT = 'papertrack-export';
export const EXPORT_VERSION = 1;

export const PaperTrackDataSchema = z.object({
  manuscripts: z.array(ManuscriptSchema),
  submissions: z.array(SubmissionSchema),
  events: z.array(EditorialEventSchema),
  snapshots: z.array(TrackingSnapshotSchema),
});
export type PaperTrackData = z.infer<typeof PaperTrackDataSchema>;

export const PaperTrackExportSchema = z
  .object({
    format: z.literal(EXPORT_FORMAT),
    version: z.literal(EXPORT_VERSION),
    exportedAt: InstantSchema,
    data: PaperTrackDataSchema,
  })
  .superRefine((doc, ctx) => {
    for (const issue of findIntegrityIssues(doc.data)) {
      ctx.addIssue({ code: 'custom', message: issue.message, path: ['data', ...issue.path] });
    }
  });
export type PaperTrackExport = z.infer<typeof PaperTrackExportSchema>;

export function emptyData(): PaperTrackData {
  return { manuscripts: [], submissions: [], events: [], snapshots: [] };
}

export function createExport(
  data: PaperTrackData,
  ctx: DomainContext = systemContext,
): PaperTrackExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: nowIso(ctx),
    data,
  };
}

/**
 * Validate an untrusted value (e.g. a user-selected JSON file) as a PaperTrack
 * export: shape, field values and referential integrity.
 */
export function parseExport(input: unknown): PaperTrackExport {
  if (typeof input === 'object' && input !== null) {
    const { format, version } = input as { format?: unknown; version?: unknown };
    if (format !== EXPORT_FORMAT) {
      throw new DomainValidationError('Not a PaperTrack export file', []);
    }
    if (typeof version === 'number' && version > EXPORT_VERSION) {
      throw new DomainValidationError(
        `This file was created by a newer version of PaperTrack (format version ${version})`,
        [],
      );
    }
  }
  return parseWith(PaperTrackExportSchema, input, 'Invalid PaperTrack export');
}

interface IntegrityIssue {
  message: string;
  path: (string | number)[];
}

function findIntegrityIssues(data: PaperTrackData): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];

  const checkUniqueIds = (collection: keyof PaperTrackData) => {
    const seen = new Set<string>();
    data[collection].forEach((item, index) => {
      if (seen.has(item.id)) {
        issues.push({ message: `duplicate id ${item.id}`, path: [collection, index, 'id'] });
      }
      seen.add(item.id);
    });
    return seen;
  };

  const manuscriptIds = checkUniqueIds('manuscripts');
  const submissionIds = checkUniqueIds('submissions');
  checkUniqueIds('events');
  checkUniqueIds('snapshots');

  data.submissions.forEach((submission, index) => {
    if (!manuscriptIds.has(submission.manuscriptId)) {
      issues.push({
        message: `unknown manuscript ${submission.manuscriptId}`,
        path: ['submissions', index, 'manuscriptId'],
      });
    }
  });

  const idempotencyKeys = new Set<string>();
  data.events.forEach((event, index) => {
    if (!submissionIds.has(event.submissionId)) {
      issues.push({
        message: `unknown submission ${event.submissionId}`,
        path: ['events', index, 'submissionId'],
      });
    }
    if (idempotencyKeys.has(event.idempotencyKey)) {
      issues.push({
        message: 'duplicate idempotency key',
        path: ['events', index, 'idempotencyKey'],
      });
    }
    idempotencyKeys.add(event.idempotencyKey);
  });

  data.snapshots.forEach((snapshot, index) => {
    if (!submissionIds.has(snapshot.submissionId)) {
      issues.push({
        message: `unknown submission ${snapshot.submissionId}`,
        path: ['snapshots', index, 'submissionId'],
      });
    }
  });

  return issues;
}
