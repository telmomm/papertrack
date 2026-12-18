import { createLocalStore } from '@papertrack/storage-local';

/** The app's single local data store (IndexedDB database `papertrack`). */
export const store = createLocalStore();

/**
 * Ask the browser not to evict PaperTrack's data under storage pressure.
 * Browsers may grant or deny this silently; data is stored either way.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function isStoragePersistent(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    return false;
  }
}
