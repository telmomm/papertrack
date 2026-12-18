import { describe, expect, it } from 'vitest';
import { canCheckNow, nextCheckAt } from './schedule.ts';

const now = new Date('2026-03-01T12:00:00.000Z');
const hoursLater = (date: Date) => (date.getTime() - now.getTime()) / 3_600_000;

describe('check schedule', () => {
  it('checks every 6 hours, and closed submissions monthly', () => {
    expect(hoursLater(nextCheckAt({ kind: 'success' }, now))).toBe(6);
    expect(hoursLater(nextCheckAt({ kind: 'closed' }, now))).toBe(720);
  });

  it('backs off after consecutive failures, up to a day', () => {
    const after = (failures: number) =>
      hoursLater(nextCheckAt({ kind: 'failure', code: 'network_error', failures }, now));
    expect([1, 2, 3, 4, 9].map(after)).toEqual([0.5, 2, 6, 24, 24]);
  });

  it('waits a day when the link itself is the problem', () => {
    expect(hoursLater(nextCheckAt({ kind: 'failure', code: 'not_found', failures: 1 }, now))).toBe(
      24,
    );
  });

  it('allows "check now" at most every 10 minutes', () => {
    expect(canCheckNow(null, now)).toEqual({ allowed: true });
    expect(canCheckNow('2026-03-01T11:45:00.000Z', now)).toEqual({ allowed: true });
    expect(canCheckNow('2026-03-01T11:55:00.000Z', now)).toEqual({
      allowed: false,
      retryAt: new Date('2026-03-01T12:05:00.000Z'),
    });
  });
});
