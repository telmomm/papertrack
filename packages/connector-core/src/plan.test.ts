import { createManuscript, createSubmission } from '@papertrack/domain';
import { createTestContext } from '@papertrack/domain/testing';
import { describe, expect, it } from 'vitest';
import type { ConnectorResult } from './contract.ts';
import { planObservation } from './plan.ts';

function result(overrides: Partial<ConnectorResult> = {}): ConnectorResult {
  return {
    connectorId: 'test-connector',
    sourceType: 'official_tracking_url',
    observedAt: '2026-12-18T12:00:00.000Z',
    rawStatus: 'Under Review',
    normalizedStatus: 'under_review',
    confidence: 'confirmed',
    details: {
      journalName: 'Journal of Examples',
      manuscriptTitle: 'Observed title',
      submissionReference: 'JEX-1',
      submittedAt: '2026-11-25T14:33:22.000Z',
    },
    events: [
      {
        eventType: 'submission_received',
        rawStatus: null,
        occurredAt: '2026-11-25T14:33:22.000Z',
        sourceEventId: 'submitted',
        confidence: 'confirmed',
      },
    ],
    evidence: { status: '3/r0', reviewsCompleted: '0' },
    statusKey: 'status',
    ...overrides,
  };
}

function setup() {
  const ctx = createTestContext();
  const manuscript = createManuscript({}, ctx);
  const submission = createSubmission(manuscript.id, { publisherId: 'elsevier' }, ctx);
  return { ctx, manuscript, submission };
}

describe('planObservation', () => {
  it('fills empty fields, records the status and a snapshot on the first observation', () => {
    const { ctx, manuscript, submission } = setup();
    const plan = planObservation(result(), { submission, manuscript, previousSnapshot: null }, ctx);

    expect(plan.submission).toMatchObject({
      journalName: 'Journal of Examples',
      submissionReference: 'JEX-1',
      submittedAt: '2026-11-25T14:33:22.000Z',
      revision: 1,
    });
    expect(plan.manuscript).toMatchObject({ title: 'Observed title', revision: 1 });
    expect(plan.events.map((e) => [e.eventType, e.rawStatus])).toEqual([
      ['submission_received', null],
      ['under_review', 'Under Review'],
    ]);
    expect(plan.events.every((e) => e.sourceType === 'official_tracking_url')).toBe(true);
    // Events observed together keep their order.
    expect(plan.events[0]!.observedAt < plan.events[1]!.observedAt).toBe(true);
    expect(plan.snapshot).toMatchObject({
      connectorId: 'test-connector',
      observedAt: '2026-12-18T12:00:00.000Z',
      normalizedStatus: 'under_review',
      evidence: { status: '3/r0' },
    });
  });

  it('never overwrites what the user wrote', () => {
    const { ctx, manuscript } = setup();
    const submission = createSubmission(manuscript.id, { journalName: 'My name for it' }, ctx);
    const named = { ...manuscript, title: 'My title' };
    const plan = planObservation(
      result({ details: { ...result().details, submissionReference: null, submittedAt: null } }),
      { submission, manuscript: named, previousSnapshot: null },
      ctx,
    );
    expect(plan.submission).toBeNull();
    expect(plan.manuscript).toBeNull();
  });

  it('adds a status event only when the status changes', () => {
    const { ctx, manuscript, submission } = setup();
    const first = planObservation(
      result(),
      { submission, manuscript, previousSnapshot: null },
      ctx,
    );

    const same = planObservation(
      result({ observedAt: '2026-12-19T12:00:00.000Z' }),
      { submission, manuscript, previousSnapshot: first.snapshot },
      ctx,
    );
    expect(same.events.map((e) => e.eventType)).toEqual(['submission_received']);
    // Same idempotency key as before: storage will not duplicate it.
    expect(same.events[0]!.idempotencyKey).toBe(first.events[0]!.idempotencyKey);

    const changed = planObservation(
      result({
        observedAt: '2026-12-20T12:00:00.000Z',
        rawStatus: 'Required Reviews Complete',
        normalizedStatus: 'review_round_completed',
        evidence: { status: '4/r0' },
      }),
      { submission, manuscript, previousSnapshot: same.snapshot },
      ctx,
    );
    expect(changed.events.map((e) => e.eventType)).toEqual([
      'submission_received',
      'review_round_completed',
    ]);
  });
});
