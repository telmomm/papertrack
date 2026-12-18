import { describe, expect, it } from 'vitest';
import {
  CONFIDENCE_LEVELS,
  NORMALIZED_EVENT_TYPES,
  SOURCE_TYPES,
  isClosedEventType,
  isConfidence,
  isNormalizedEventType,
  isSourceType,
} from './vocabulary.ts';

describe('domain vocabulary', () => {
  it.each([
    ['normalized event types', NORMALIZED_EVENT_TYPES],
    ['source types', SOURCE_TYPES],
    ['confidence levels', CONFIDENCE_LEVELS],
  ])('%s contain no duplicates and use snake_case', (_name, values) => {
    expect(new Set(values).size).toBe(values.length);
    for (const value of values) {
      expect(value).toMatch(/^[a-z]+(_[a-z]+)*$/);
    }
  });

  it('recognizes known normalized event types', () => {
    expect(isNormalizedEventType('editor_assigned')).toBe(true);
    expect(isNormalizedEventType('accepted')).toBe(true);
  });

  it('rejects raw publisher wording and non-string values', () => {
    expect(isNormalizedEventType('With Editor')).toBe(false);
    expect(isNormalizedEventType('')).toBe(false);
    expect(isNormalizedEventType(null)).toBe(false);
    expect(isNormalizedEventType(42)).toBe(false);
  });

  it('treats only known final outcomes as closed', () => {
    expect(isClosedEventType('rejected')).toBe(true);
    expect(isClosedEventType('published_in_issue')).toBe(true);
    expect(isClosedEventType('accepted')).toBe(false);
    expect(isClosedEventType('decision_pending')).toBe(false);
    expect(isClosedEventType(null)).toBe(false);
  });

  it('validates source types and confidence levels', () => {
    expect(isSourceType('official_tracking_url')).toBe(true);
    expect(isSourceType('email')).toBe(false);
    expect(isConfidence('inferred')).toBe(true);
    expect(isConfidence('probable')).toBe(false);
  });
});
