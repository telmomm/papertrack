import type { ConnectorResult } from '@papertrack/connector-core';
import type { CapturedSubmission, PortalReader } from './reader.ts';

/** Express one captured submission as a connector result, to apply it like any observation. */
export function capturedToResult(
  reader: PortalReader,
  item: CapturedSubmission,
  observedAt: string,
): ConnectorResult {
  const evidence: Record<string, string> = { status: item.rawStatus ?? '' };
  if (item.statusDate) evidence.statusDate = item.statusDate;
  return {
    connectorId: reader.id,
    sourceType: 'official_portal_capture',
    observedAt,
    rawStatus: item.rawStatus,
    normalizedStatus: item.normalizedStatus,
    confidence: item.normalizedStatus ? 'confirmed' : 'unknown',
    details: {
      journalName: item.journalName,
      manuscriptTitle: item.title,
      submissionReference: item.reference,
      submittedAt: item.submittedAt,
    },
    events: item.submittedAt
      ? [
          {
            eventType: 'submission_received',
            rawStatus: null,
            occurredAt: item.submittedAt,
            sourceEventId: 'submitted',
            confidence: 'confirmed',
          },
        ]
      : [],
    evidence,
    statusKey: 'status',
  };
}

/** Comparable form of a manuscript number. */
export function normalizeReference(reference: string | null): string | null {
  const value = reference?.trim().toUpperCase();
  return value ? value : null;
}
