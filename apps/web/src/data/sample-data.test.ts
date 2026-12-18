import { createExport, latestEvent, parseExport } from '@papertrack/domain';
import { createTestContext } from '@papertrack/domain/testing';
import { describe, expect, it } from 'vitest';
import { createSampleData } from './sample-data.ts';

describe('sample data', () => {
  it('is a valid, importable PaperTrack export', () => {
    const data = createSampleData(createTestContext());
    expect(() => parseExport(JSON.parse(JSON.stringify(createExport(data))))).not.toThrow();
  });

  it('includes a manuscript with several submissions and an unmapped raw status', () => {
    const data = createSampleData(createTestContext());
    const [imaging] = data.manuscripts;
    const submissions = data.submissions.filter((s) => s.manuscriptId === imaging?.id);
    expect(submissions).toHaveLength(2);

    const current = submissions[1]!;
    const latest = latestEvent(data.events.filter((e) => e.submissionId === current.id));
    expect(latest).toMatchObject({ eventType: null, rawStatus: 'Required Reviews Completed' });
  });

  it('is clearly fictitious', () => {
    const data = createSampleData(createTestContext());
    for (const manuscript of data.manuscripts) {
      expect(manuscript.title).toMatch(/^Example: /);
    }
  });
});
