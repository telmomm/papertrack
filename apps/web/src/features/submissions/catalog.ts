import { getPublisher } from '@papertrack/domain';

/**
 * Submission platforms the user can pick from. Publishers come from the domain
 * catalogue (`PUBLISHERS` in @papertrack/domain), shared with the connectors.
 * Listing an entry here does NOT mean PaperTrack can track it automatically.
 */
export const PLATFORMS: readonly { id: string; name: string }[] = [
  { id: 'editorial-manager', name: 'Editorial Manager' },
  { id: 'scholarone', name: 'ScholarOne Manuscripts' },
  { id: 'snapp', name: 'Springer Nature SNAPP' },
  { id: 'mdpi-susy', name: 'MDPI SuSy' },
  { id: 'ejournalpress', name: 'eJournalPress' },
  { id: 'other', name: 'Other' },
];

export function publisherName(id: string | null): string | null {
  if (id === null) return null;
  return getPublisher(id)?.name ?? id;
}

export function platformName(id: string | null): string | null {
  if (id === null) return null;
  return PLATFORMS.find((p) => p.id === id)?.name ?? id;
}
