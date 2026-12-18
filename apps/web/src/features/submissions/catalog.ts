/**
 * Publishers and submission platforms the user can pick from. Identifiers are
 * stable slugs; they will be shared with the connector registry (Milestone 4).
 * Listing an entry here does NOT mean PaperTrack can track it automatically.
 */
export const PUBLISHERS: readonly { id: string; name: string }[] = [
  { id: 'elsevier', name: 'Elsevier' },
  { id: 'springer-nature', name: 'Springer Nature' },
  { id: 'ieee', name: 'IEEE' },
  { id: 'wiley', name: 'Wiley' },
  { id: 'mdpi', name: 'MDPI' },
  { id: 'taylor-francis', name: 'Taylor & Francis' },
  { id: 'sage', name: 'SAGE' },
  { id: 'oup', name: 'Oxford University Press' },
  { id: 'acs', name: 'ACS Publications' },
  { id: 'iop', name: 'IOP Publishing' },
  { id: 'frontiers', name: 'Frontiers' },
  { id: 'plos', name: 'PLOS' },
  { id: 'other', name: 'Other' },
];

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
  return PUBLISHERS.find((p) => p.id === id)?.name ?? id;
}

export function platformName(id: string | null): string | null {
  if (id === null) return null;
  return PLATFORMS.find((p) => p.id === id)?.name ?? id;
}
