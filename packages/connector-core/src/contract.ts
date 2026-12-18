import {
  ATTENTION_REASONS,
  type Confidence,
  type NormalizedEventType,
  type SourceType,
} from '@papertrack/domain';

/**
 * Where a connector runs:
 * - `browser`: in the web app, calling an official endpoint that allows it
 *   (CORS). Nothing passes through PaperTrack servers.
 * - `worker`: in the PaperTrack server's worker process (scheduled tracking,
 *   endpoints a browser cannot call, portal accounts).
 */
export type ConnectorRuntime = 'browser' | 'worker';

/** Connectors never produce manual data. */
export type ObservedSourceType = Exclude<SourceType, 'manual_user_input'>;
export type ObservedConfidence = Exclude<Confidence, 'manual'>;

/** What a connector can obtain. Every `true` must be backed by tests and docs. */
export interface ConnectorCapabilities {
  trackingUrl: boolean;
  officialApi: boolean;
  authenticatedAccess: boolean;
  statusHistory: boolean;
  assignedEditor: boolean;
  reviewerCounts: boolean;
  reviewReports: boolean;
  productionStatus: boolean;
}

export interface TrackingInput {
  /** Personal tracking link. Sensitive: never log it. */
  trackingUrl: string;
}

/** Minimal `fetch` surface connectors need (injected, so tests never hit the network). */
export type FetchLike = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface ConnectorContext {
  fetch: FetchLike;
  now(): Date;
  signal?: AbortSignal;
}

/** An event the connector observed, before it is attached to a submission. */
export interface ObservedEventDraft {
  eventType: NormalizedEventType | null;
  rawStatus: string | null;
  occurredAt: string | null;
  /** Stable identifier within the source, used for idempotency. */
  sourceEventId: string;
  confidence: ObservedConfidence;
  metadata?: Record<string, string | number | boolean | null>;
}

/** Descriptive data the source reports about the submission. */
export interface ObservedDetails {
  journalName: string | null;
  manuscriptTitle: string | null;
  submissionReference: string | null;
  submittedAt: string | null;
}

export interface ConnectorResult {
  connectorId: string;
  sourceType: ObservedSourceType;
  observedAt: string;
  rawStatus: string | null;
  normalizedStatus: NormalizedEventType | null;
  confidence: ObservedConfidence;
  details: ObservedDetails;
  /**
   * Events implied by this observation, oldest first. Status events are
   * produced by {@link planObservation} when the status changes, so
   * connectors list only events with their own stable identity here.
   */
  events: ObservedEventDraft[];
  /** Minimal structured evidence: never full pages, tokens or personal names. */
  evidence: Record<string, string>;
  /** Key in `evidence` that identifies the current status (to detect changes). */
  statusKey: string;
}

export interface TrackingConnector {
  id: string;
  publisherId: string;
  displayName: string;
  runtime: ConnectorRuntime;
  capabilities: ConnectorCapabilities;
  canHandle(input: TrackingInput): boolean;
  fetchSnapshot(input: TrackingInput, context: ConnectorContext): Promise<ConnectorResult>;
}

export const CONNECTOR_ERROR_CODES = [
  /** The input is not something this connector accepts. */
  'invalid_input',
  /** The source does not know this submission (expired or wrong link). */
  'not_found',
  'rate_limited',
  'network_error',
  'timeout',
  /** The source answered with something this connector does not understand. */
  'unexpected_response',
] as const;
export type ConnectorErrorCode = (typeof CONNECTOR_ERROR_CODES)[number];

/** Typed, user-presentable connector failure. Messages never include the tracking link. */
export class ConnectorError extends Error {
  override name = 'ConnectorError';

  constructor(
    readonly code: ConnectorErrorCode,
    message: string,
  ) {
    super(message);
  }

  get retryable(): boolean {
    return this.code === 'network_error' || this.code === 'timeout' || this.code === 'rate_limited';
  }
}

/** Credentials of a portal account, opened by the worker just for a sign-in. */
export interface PortalCredentials {
  username: string;
  /** Never log it, never put it in errors. */
  password: string;
}

export interface PortalSignInInput {
  /** Portal site, for portals with a site per journal. */
  siteUrl: string | null;
  credentials: PortalCredentials;
  /** Session kept from the last sign-in (opaque to everyone but the connector). */
  session: string | null;
}

export interface PortalContext {
  now(): Date;
  signal?: AbortSignal;
}

/**
 * Connector of a portal that requires signing in (Milestones S6, S7). Runs
 * only in the worker. Read only: it never submits, edits or replies.
 */
export interface PortalConnector {
  portalId: string;
  displayName: string;
  /**
   * Sign in (or confirm the stored session still works). Returns the session
   * to keep for next time. Throws {@link PortalSignInError}.
   */
  signIn(input: PortalSignInInput, context: PortalContext): Promise<{ session: string | null }>;
}

export const PORTAL_SIGN_IN_ERROR_CODES = [
  ...ATTENTION_REASONS,
  'network_error',
  'timeout',
  'rate_limited',
  'unexpected_response',
] as const;
export type PortalSignInErrorCode = (typeof PORTAL_SIGN_IN_ERROR_CODES)[number];

/** Typed sign-in failure. Messages never include credentials. */
export class PortalSignInError extends Error {
  override name = 'PortalSignInError';

  constructor(
    readonly code: PortalSignInErrorCode,
    message: string,
  ) {
    super(message);
  }

  /** Only the user can fix it (password, two-factor, CAPTCHA, locked account). */
  get needsAttention(): boolean {
    return (ATTENTION_REASONS as readonly string[]).includes(this.code);
  }
}
