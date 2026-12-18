import { describe, expect, it } from 'vitest';
import {
  buildIdempotencyKey,
  compareEventsChronologically,
  createManualEvent,
  createObservedEvent,
  isManualEvent,
  latestEvent,
} from './editorial-event.ts';
import { DomainError, DomainValidationError } from './errors.ts';
import { createTestContext } from './testing.ts';

describe('manual events', () => {
  it('are marked as manual input with manual confidence and a unique key', () => {
    const ctx = createTestContext();
    const event = createManualEvent(
      { submissionId: 's1', eventType: 'editor_assigned', occurredAt: '2026-02-01' },
      ctx,
    );

    expect(event).toMatchObject({
      submissionId: 's1',
      eventType: 'editor_assigned',
      rawStatus: null,
      occurredAt: '2026-02-01',
      observedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'manual_user_input',
      sourceReference: null,
      confidence: 'manual',
      idempotencyKey: `manual:${event.id}`,
    });
    expect(isManualEvent(event)).toBe(true);

    const second = createManualEvent({ submissionId: 's1', eventType: 'editor_assigned' }, ctx);
    expect(second.idempotencyKey).not.toBe(event.idempotencyKey);
  });

  it('may carry only a raw status when no normalized type applies', () => {
    const event = createManualEvent(
      { submissionId: 's1', eventType: null, rawStatus: 'Awaiting AE recommendation' },
      createTestContext(),
    );
    expect(event.eventType).toBeNull();
    expect(event.rawStatus).toBe('Awaiting AE recommendation');
  });

  it('require a normalized type or a raw status', () => {
    expect(() =>
      createManualEvent(
        { submissionId: 's1', eventType: null, rawStatus: '  ' },
        createTestContext(),
      ),
    ).toThrow(DomainValidationError);
  });
});

describe('observed events', () => {
  const base = {
    submissionId: 's1',
    eventType: 'editor_assigned' as const,
    rawStatus: 'With Editor',
    occurredAt: '2026-02-01T10:00:00.000Z',
    sourceType: 'official_tracking_url' as const,
    sourceReference: 'elsevier-track-url',
    confidence: 'confirmed' as const,
  };

  it('get the same idempotency key for the same observation', () => {
    const ctx = createTestContext();
    const first = createObservedEvent(base, ctx);
    ctx.advance(86_400_000);
    const again = createObservedEvent({ ...base, rawStatus: ' With Editor ' }, ctx);

    expect(again.idempotencyKey).toBe(first.idempotencyKey);
    expect(again.observedAt).not.toBe(first.observedAt);
    expect(isManualEvent(first)).toBe(false);
  });

  it('get different keys when any identifying field differs', () => {
    const key = buildIdempotencyKey(base);
    expect(buildIdempotencyKey({ ...base, rawStatus: 'Under Review' })).not.toBe(key);
    expect(buildIdempotencyKey({ ...base, occurredAt: null })).not.toBe(key);
    expect(buildIdempotencyKey({ ...base, sourceEventId: 'evt-9' })).not.toBe(key);
    expect(buildIdempotencyKey({ ...base, submissionId: 's2' })).not.toBe(key);
  });

  it('keep the source event id in metadata', () => {
    const event = createObservedEvent({ ...base, sourceEventId: 'evt-9' }, createTestContext());
    expect(event.metadata).toEqual({ sourceEventId: 'evt-9' });
  });

  it('cannot pretend to be manual input', () => {
    expect(() =>
      createObservedEvent(
        { ...base, sourceType: 'manual_user_input' as never },
        createTestContext(),
      ),
    ).toThrow(DomainError);
  });
});

describe('timeline ordering', () => {
  const ctx = createTestContext();
  const submitted = createManualEvent(
    { submissionId: 's1', eventType: 'submission_received', occurredAt: '2026-01-10' },
    ctx,
  );
  const withEditor = createManualEvent(
    { submissionId: 's1', eventType: 'editor_assigned', occurredAt: '2026-01-20T08:00:00.000Z' },
    ctx,
  );
  ctx.advance(1000);
  // Observed later, but with no date from the source: placed at its observation time.
  const unknown = createManualEvent(
    { submissionId: 's1', eventType: null, rawStatus: 'Pending' },
    ctx,
  );

  it('orders by occurrence date, falling back to observation date', () => {
    const sorted = [unknown, withEditor, submitted].sort(compareEventsChronologically);
    expect(sorted.map((e) => e.id)).toEqual([unknown.id, submitted.id, withEditor.id]);
  });

  it('reports the latest event without inventing a normalized status', () => {
    const lateRaw = { ...unknown, occurredAt: '2026-03-01' };
    expect(latestEvent([submitted, withEditor])?.id).toBe(withEditor.id);
    expect(latestEvent([submitted, lateRaw, withEditor])?.eventType).toBeNull();
    expect(latestEvent([])).toBeNull();
  });
});
