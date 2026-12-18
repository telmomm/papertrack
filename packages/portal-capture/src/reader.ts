import type { NormalizedEventType } from '@papertrack/domain';
import type { PortalCapture } from './capture.ts';

/** One submission as a portal shows it to the author. */
export interface CapturedSubmission {
  /** Manuscript number assigned by the journal; used to match existing submissions. */
  reference: string | null;
  title: string | null;
  journalName: string | null;
  /** Status exactly as the portal words it. */
  rawStatus: string | null;
  /** Normalized status, only when the mapping is reliable. */
  normalizedStatus: NormalizedEventType | null;
  /** When the current status started, if the portal says. */
  statusDate: string | null;
  submittedAt: string | null;
}

export interface PortalReader {
  /** Stable id, used as the connector id of snapshots. */
  id: string;
  /** Portal name shown to the user (e.g. "ScholarOne Manuscripts"). */
  portalName: string;
  /** Publisher the captured submissions belong to. */
  publisherId: string;
  /** Whether this capture looks like a page this reader understands. */
  recognizes(capture: PortalCapture): boolean;
  /** Extract submissions; throw {@link PortalFormatError} rather than guess. */
  read(capture: PortalCapture): CapturedSubmission[];
}

/** The capture is not in a format any reader understands. Never answered with invented data. */
export class PortalFormatError extends Error {
  override name = 'PortalFormatError';
  readonly code = 'portal_format_unrecognized';
}

export interface PortalReading {
  reader: PortalReader;
  submissions: CapturedSubmission[];
}

/** Find the reader for a capture and read it. */
export function readCapture(
  capture: PortalCapture,
  readers: readonly PortalReader[],
): PortalReading {
  const reader = readers.find((candidate) => candidate.recognizes(capture));
  if (!reader) {
    throw new PortalFormatError(
      'PaperTrack does not recognize this page. Open your list of submissions in a supported portal and try again.',
    );
  }
  const submissions = reader.read(capture);
  if (submissions.length === 0) {
    throw new PortalFormatError(`No submissions were found on this ${reader.portalName} page.`);
  }
  return { reader, submissions };
}
