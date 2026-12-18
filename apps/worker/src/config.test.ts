import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';
import { QUEUES } from './queues.ts';

describe('worker configuration', () => {
  it('requires a database and checks every 15 minutes by default', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(loadConfig({ DATABASE_URL: 'postgres://x' }).SCHEDULE_CRON).toBe('*/15 * * * *');
  });

  it('has unique queue names', () => {
    const names = Object.values(QUEUES);
    expect(new Set(names).size).toBe(names.length);
  });
});
