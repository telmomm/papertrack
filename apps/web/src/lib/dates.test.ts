import { describe, expect, it } from 'vitest';
import { daysSince, formatDate, formatDays, isDateOnly, todayIsoDate } from './dates.ts';

describe('dates', () => {
  it('distinguishes calendar dates from instants', () => {
    expect(isDateOnly('2026-01-31')).toBe(true);
    expect(isDateOnly('2026-01-31T09:30:00.000Z')).toBe(false);
  });

  it('never shifts a calendar date across time zones', () => {
    const expected = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
      new Date(2026, 0, 31),
    );
    expect(formatDate('2026-01-31')).toBe(expected);
  });

  it('counts calendar days', () => {
    const now = new Date(2026, 2, 10, 23, 59);
    expect(daysSince('2026-03-10', now)).toBe(0);
    expect(daysSince('2026-03-01', now)).toBe(9);
    expect(daysSince(new Date(2026, 2, 9, 0, 1).toISOString(), now)).toBe(1);
    expect(daysSince('2026-04-01', now)).toBe(0);
  });

  it('formats durations and today', () => {
    expect(formatDays(0)).toBe('today');
    expect(formatDays(1)).toBe('1 day');
    expect(formatDays(12)).toBe('12 days');
    expect(todayIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
