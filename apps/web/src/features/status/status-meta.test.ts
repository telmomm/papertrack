import { NORMALIZED_EVENT_TYPES } from '@papertrack/domain';
import { describe, expect, it } from 'vitest';
import { STATUS_GROUPS, STATUS_META } from './status-meta.ts';

describe('status metadata', () => {
  it('has a label for every normalized event type', () => {
    for (const type of NORMALIZED_EVENT_TYPES) {
      expect(STATUS_META[type].label).not.toBe('');
    }
  });

  it('places every event type in exactly one picker group', () => {
    const grouped = STATUS_GROUPS.flatMap((group) => group.types);
    expect([...grouped].sort()).toEqual([...NORMALIZED_EVENT_TYPES].sort());
  });
});
