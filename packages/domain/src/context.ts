/**
 * Side effects the domain needs (time and identifiers), injected so that
 * domain functions stay pure and deterministic under test.
 */
export interface DomainContext {
  /** Current instant. */
  now(): Date;
  /** New unique identifier (UUID v4 by default). */
  newId(): string;
}

/** Web Crypto, available in browsers, Workers and Node ≥ 19 (typed here to avoid DOM libs). */
const webCrypto = (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto;

/** Default context backed by the platform clock and Web Crypto. */
export const systemContext: DomainContext = {
  now: () => new Date(),
  newId: () => webCrypto.randomUUID(),
};

/** All instants are stored as UTC ISO 8601 strings, e.g. `2026-01-31T09:30:00.000Z`. */
export function nowIso(ctx: DomainContext): string {
  return ctx.now().toISOString();
}
