import { describe, expect, it } from 'vitest';
import { DomainValidationError } from './errors.ts';
import { createManuscript, updateManuscript } from './manuscript.ts';
import { createSubmission, trackSubmission, updateSubmission } from './submission.ts';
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

  it('allows a manuscript without a title (implicit manuscripts)', () => {
    expect(createManuscript({ title: '   ' }, createTestContext()).title).toBeNull();
    expect(createManuscript({}, createTestContext()).title).toBeNull();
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
      trackingUrl: null,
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

describe('tracking a submission', () => {
  const elsevierLink =
    'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000000';

  it('creates an implicit manuscript when none is linked', () => {
    const ctx = createTestContext();
    const { manuscript, submission } = trackSubmission(
      { publisherId: 'elsevier', trackingUrl: `  ${elsevierLink} ` },
      ctx,
    );

    expect(manuscript).toMatchObject({ id: 'id-0001', title: null });
    expect(submission).toMatchObject({
      manuscriptId: 'id-0001',
      publisherId: 'elsevier',
      journalName: null,
      trackingUrl: elsevierLink,
    });
  });

  it('links a resubmission to an existing manuscript', () => {
    const { manuscript, submission } = trackSubmission(
      { manuscriptId: 'manuscript-1', publisherId: 'mdpi', journalName: 'Sensors' },
      createTestContext(),
    );
    expect(manuscript).toBeNull();
    expect(submission.manuscriptId).toBe('manuscript-1');
  });

  it('requires a tracking link for publishers that provide one', () => {
    expect(() => trackSubmission({ publisherId: 'elsevier' }, createTestContext())).toThrow(
      expect.objectContaining({
        fieldErrors: { trackingUrl: 'Paste your Elsevier tracking link.' },
      }),
    );
  });

  it('rejects a link that does not belong to the chosen publisher', () => {
    expect(() =>
      trackSubmission(
        { publisherId: 'elsevier', trackingUrl: 'https://example.com/track' },
        createTestContext(),
      ),
    ).toThrow(
      expect.objectContaining({
        constructor: DomainValidationError,
        fieldErrors: { trackingUrl: 'This is not an Elsevier tracking link.' },
      }),
    );
  });

  it('rejects non-https links and links with credentials', () => {
    for (const trackingUrl of ['http://elsevier.com/x', 'https://u:p@elsevier.com/x', 'nope']) {
      expect(() => createSubmission('m', { trackingUrl }, createTestContext())).toThrow(
        /trackingUrl/,
      );
    }
  });
});
