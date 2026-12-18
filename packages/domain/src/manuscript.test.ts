import { describe, expect, it } from 'vitest';
import { DomainValidationError } from './errors.ts';
import { createManuscript, updateManuscript } from './manuscript.ts';
import { createSubmission, updateSubmission } from './submission.ts';
import { createTestContext } from './testing.ts';

describe('manuscripts', () => {
  it('creates a manuscript with defaults, trimmed text and timestamps', () => {
    const ctx = createTestContext();
    const manuscript = createManuscript(
      { title: '  Deep learning for bioimaging  ', shortTitle: '', authors: [' A. Author '] },
      ctx,
    );

    expect(manuscript).toEqual({
      id: 'id-0001',
      title: 'Deep learning for bioimaging',
      shortTitle: null,
      authors: ['A. Author'],
      doi: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      revision: 0,
    });
  });

  it('rejects a manuscript without a title, reporting the field', () => {
    expect(() => createManuscript({ title: '   ' }, createTestContext())).toThrow(
      expect.objectContaining({
        constructor: DomainValidationError,
        fieldErrors: { title: 'This field is required.' },
      }),
    );
  });

  it('updates fields, bumps revision and updatedAt, and keeps identity', () => {
    const ctx = createTestContext();
    const original = createManuscript({ title: 'Draft title' }, ctx);
    ctx.advance(60_000);

    const updated = updateManuscript(original, { title: 'Final title', doi: '10.1000/xyz' }, ctx);

    expect(updated).toMatchObject({
      id: original.id,
      title: 'Final title',
      doi: '10.1000/xyz',
      createdAt: original.createdAt,
      updatedAt: '2026-01-01T00:01:00.000Z',
      revision: 1,
    });
  });
});

describe('submissions', () => {
  it('creates a submission linked to a manuscript', () => {
    const ctx = createTestContext();
    const submission = createSubmission(
      'manuscript-1',
      { journalName: 'Journal of Testing', submittedAt: '2026-01-15', publisherId: '' },
      ctx,
    );

    expect(submission).toMatchObject({
      manuscriptId: 'manuscript-1',
      journalName: 'Journal of Testing',
      publisherId: null,
      platformId: null,
      submissionReference: null,
      submittedAt: '2026-01-15',
      revision: 0,
    });
  });

  it('rejects malformed dates', () => {
    expect(() =>
      createSubmission('m', { journalName: 'J', submittedAt: '15/01/2026' }, createTestContext()),
    ).toThrow(/submittedAt/);
  });

  it('never moves a submission to another manuscript on update', () => {
    const ctx = createTestContext();
    const submission = createSubmission('manuscript-1', { journalName: 'J' }, ctx);
    const updated = updateSubmission(
      submission,
      { journalName: 'Other journal', manuscriptId: 'manuscript-2' } as never,
      ctx,
    );

    expect(updated.manuscriptId).toBe('manuscript-1');
    expect(updated.journalName).toBe('Other journal');
    expect(updated.revision).toBe(1);
  });
});
