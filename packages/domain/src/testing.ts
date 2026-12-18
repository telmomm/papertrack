import type { DomainContext } from './context.ts';

/**
 * Deterministic context for tests: sequential ids and a manually advanced clock.
 * Exported so storage and app tests can reuse it.
 */
export function createTestContext(start = '2026-01-01T00:00:00.000Z'): DomainContext & {
  advance(ms: number): void;
} {
  let time = new Date(start).getTime();
  let counter = 0;
  return {
    now: () => new Date(time),
    newId: () => `id-${String(++counter).padStart(4, '0')}`,
    advance: (ms) => {
      time += ms;
    },
  };
}
