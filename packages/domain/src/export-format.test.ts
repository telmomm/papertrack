import { describe, expect, it } from 'vitest';
import { createManualEvent } from './editorial-event.ts';
import { DomainValidationError } from './errors.ts';
import { createExport, emptyData, type PaperTrackData, parseExport } from './export-format.ts';
import { createManuscript } from './manuscript.ts';
import { createSubmission } from './submission.ts';
import { createTestContext } from './testing.ts';
import { createTrackingSnapshot } from './tracking-snapshot.ts';

function sampleData(): PaperTrackData {
  const ctx = createTestContext();
  const manuscript = createManuscript({ title: 'A manuscript' }, ctx);
  const submission = createSubmission(manuscript.id, { journalName: 'Journal A' }, ctx);
  const event = createManualEvent(
    { submissionId: submission.id, eventType: 'submission_received' },
    ctx,
  );
  const snapshot = createTrackingSnapshot(
    {
      submissionId: submission.id,
      connectorId: 'test-connector',
      rawStatus: 'Submitted to Journal',
      normalizedStatus: 'submission_received',
      sourceType: 'official_tracking_url',
      confidence: 'confirmed',
      evidence: { statusLabel: 'Submitted to Journal' },
    },
    ctx,
  );
  return {
    manuscripts: [manuscript],
    submissions: [submission],
    events: [event],
    snapshots: [snapshot],
  };
}

/** Simulate writing the export to a file and reading it back. */
function roundTrip(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('export format', () => {
  it('round-trips through JSON', () => {
    const exported = createExport(sampleData(), createTestContext());
    expect(parseExport(roundTrip(exported))).toEqual(exported);
  });

  it('accepts an empty export', () => {
    const exported = createExport(emptyData(), createTestContext());
    expect(parseExport(roundTrip(exported)).data).toEqual(emptyData());
  });

  it('rejects files that are not PaperTrack exports', () => {
    expect(() => parseExport({ hello: 'world' })).toThrow('Not a PaperTrack export file');
    expect(() => parseExport(null)).toThrow(DomainValidationError);
    expect(() => parseExport('text')).toThrow(DomainValidationError);
  });

  it('rejects exports from a newer format version', () => {
    const exported = { ...createExport(emptyData()), version: 3 };
    expect(() => parseExport(exported)).toThrow(/newer version/);
  });

  it('rejects invalid field values', () => {
    const data = sampleData();
    const broken = roundTrip(createExport(data)) as { data: { events: { confidence: string }[] } };
    broken.data.events[0]!.confidence = 'very sure';
    expect(() => parseExport(broken)).toThrow(/data\.events\.0\.confidence/);
  });

  it('rejects broken references and duplicates', () => {
    const data = sampleData();
    const orphan = { ...data.submissions[0]!, id: 'orphan', manuscriptId: 'missing' };
    const duplicateEvent = { ...data.events[0]! };

    expect(() =>
      parseExport(
        createExport({
          ...data,
          submissions: [...data.submissions, orphan],
          events: [...data.events, duplicateEvent],
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        issues: expect.arrayContaining([
          'data.submissions.1.manuscriptId: unknown manuscript missing',
          `data.events.1.id: duplicate id ${duplicateEvent.id}`,
          'data.events.1.idempotencyKey: duplicate idempotency key',
        ]),
      }),
    );
  });

  it('reads version 1 files, adding the fields introduced in version 2', () => {
    const current = createExport(sampleData(), createTestContext());
    const v1 = roundTrip({
      ...current,
      version: 1,
      data: {
        ...current.data,
        submissions: current.data.submissions.map(({ trackingUrl: _omit, ...rest }) => rest),
      },
    });

    const parsed = parseExport(v1);
    expect(parsed.version).toBe(2);
    expect(parsed.data).toEqual(current.data);
  });
});
