import { type DomainContext, nowIso, systemContext } from './context.ts';
import { DomainError } from './errors.ts';
import { parseWith } from './parse.ts';
import { type EditorialEvent, EditorialEventSchema } from './schemas.ts';
import type { Confidence, NormalizedEventType, SourceType } from './vocabulary.ts';

/** An event recorded by hand by the user. */
export interface ManualEventInput {
  submissionId: string;
  /** Normalized type chosen by the user; `null` if only free text is given. */
  eventType: NormalizedEventType | null;
  /** Free-text status, e.g. the exact wording the portal showed. */
  rawStatus?: string | null;
  /** `YYYY-MM-DD` or a UTC ISO instant. */
  occurredAt?: string | null;
  note?: string | null;
}

/** An event observed from an automated source (connector, official API…). */
export interface ObservedEventInput {
  submissionId: string;
  eventType: NormalizedEventType | null;
  rawStatus: string | null;
  occurredAt: string | null;
  sourceType: Exclude<SourceType, 'manual_user_input'>;
  sourceReference: string | null;
  confidence: Exclude<Confidence, 'manual'>;
  /** Identifier of the event at the source, if the source provides one. */
  sourceEventId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export function isManualEvent(event: EditorialEvent): boolean {
  return event.sourceType === 'manual_user_input';
}

/**
 * Stable idempotency key for an observed event: the same observation synced
 * twice yields the same key, so it is stored only once.
 */
export function buildIdempotencyKey(input: {
  submissionId: string;
  eventType: NormalizedEventType | null;
  rawStatus: string | null;
  occurredAt: string | null;
  sourceEventId?: string | null;
}): string {
  return JSON.stringify([
    'observed',
    input.submissionId,
    input.eventType,
    input.rawStatus?.trim() ?? null,
    input.occurredAt,
    input.sourceEventId ?? null,
  ]);
}

/** Record an event entered by the user. Each manual entry is unique. */
export function createManualEvent(
  input: ManualEventInput,
  ctx: DomainContext = systemContext,
): EditorialEvent {
  const id = ctx.newId();
  return parseWith(
    EditorialEventSchema,
    {
      rawStatus: null,
      occurredAt: null,
      note: null,
      ...input,
      id,
      observedAt: nowIso(ctx),
      sourceType: 'manual_user_input',
      sourceReference: null,
      confidence: 'manual',
      idempotencyKey: `manual:${id}`,
      metadata: {},
    },
    'Invalid editorial event',
  );
}

/** Record an event observed from an automated source. */
export function createObservedEvent(
  input: ObservedEventInput,
  ctx: DomainContext = systemContext,
): EditorialEvent {
  // Guard against callers bypassing the type system (e.g. plain JS connectors).
  if ((input.sourceType as SourceType) === 'manual_user_input') {
    throw new DomainError('Observed events cannot use the manual_user_input source type');
  }
  const { sourceEventId, metadata, ...fields } = input;
  return parseWith(
    EditorialEventSchema,
    {
      ...fields,
      id: ctx.newId(),
      observedAt: nowIso(ctx),
      idempotencyKey: buildIdempotencyKey(input),
      note: null,
      metadata: { ...metadata, ...(sourceEventId ? { sourceEventId } : {}) },
    },
    'Invalid editorial event',
  );
}

/** The moment an event is placed on the timeline: when it happened if known, else when observed. */
export function eventTimelineDate(event: EditorialEvent): string {
  return event.occurredAt ?? event.observedAt;
}

/** Chronological order (oldest first), stable across calls. */
export function compareEventsChronologically(a: EditorialEvent, b: EditorialEvent): number {
  return (
    eventTimelineDate(a).localeCompare(eventTimelineDate(b)) ||
    a.observedAt.localeCompare(b.observedAt) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * The latest known event of a submission, or `null` if there are none.
 *
 * The result may have `eventType === null` (only a raw status is known): an
 * unmapped status is reported as such, never replaced by an invented one.
 */
export function latestEvent(events: readonly EditorialEvent[]): EditorialEvent | null {
  let latest: EditorialEvent | null = null;
  for (const event of events) {
    if (latest === null || compareEventsChronologically(event, latest) > 0) {
      latest = event;
    }
  }
  return latest;
}
