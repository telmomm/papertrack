import type { PortalReader } from './reader.ts';

/**
 * Portal readers available in the app. Each one is built from anonymized real
 * pages and tested with them (see docs/connectors). None yet: ScholarOne (IEEE)
 * and SNAPP (Springer Nature) are next.
 */
export const PORTAL_READERS: readonly PortalReader[] = [];
