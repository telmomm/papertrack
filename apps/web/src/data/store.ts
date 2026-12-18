import type { PaperTrackStore } from '@papertrack/domain';
import { createLocalStore } from '@papertrack/storage-local';
import { createRemoteStore } from '@papertrack/storage-remote';
import { Dexie } from 'dexie';

/** Where the app's data lives: this browser, or the signed-in user's account. */
export type StoreMode = 'local' | 'server';

/** Data in this browser (IndexedDB database `papertrack`). */
export const localStore = createLocalStore();

/** Data of the signed-in user, on the PaperTrack server. */
export const serverStore = createRemoteStore();

type Listener = () => void;

export interface AppStore extends PaperTrackStore {
  readonly mode: StoreMode;
  setMode(mode: StoreMode): void;
  /** Called after every change made through the app, and when the mode changes. */
  subscribe(listener: Listener): () => void;
  /** Tell subscribers to reload (data changed elsewhere, e.g. on the server). */
  invalidate(): void;
}

/**
 * The store the whole app uses. It forwards to the local or the server store
 * (chosen by the session) and tells subscribers when data may have changed,
 * so views can reload.
 */
function createAppStore(): AppStore {
  let mode: StoreMode = 'local';
  const listeners = new Set<Listener>();
  const current = (): PaperTrackStore => (mode === 'server' ? serverStore : localStore);
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  /** Run a write on the current store, then notify (also if it failed half-way). */
  async function write<T>(run: (store: PaperTrackStore) => Promise<T>): Promise<T> {
    try {
      return await run(current());
    } finally {
      notify();
    }
  }

  // Changes made in another tab to this browser's data.
  Dexie.on('storagemutated', () => {
    if (mode === 'local') notify();
  });

  return {
    get mode() {
      return mode;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    invalidate: notify,

    manuscripts: {
      list: () => current().manuscripts.list(),
      get: (id) => current().manuscripts.get(id),
      put: (manuscript) => write((s) => s.manuscripts.put(manuscript)),
      delete: (id) => write((s) => s.manuscripts.delete(id)),
    },
    submissions: {
      list: () => current().submissions.list(),
      listByManuscript: (id) => current().submissions.listByManuscript(id),
      get: (id) => current().submissions.get(id),
      put: (submission) => write((s) => s.submissions.put(submission)),
      putTracked: (tracked) => write((s) => s.submissions.putTracked(tracked)),
      delete: (id) => write((s) => s.submissions.delete(id)),
    },
    events: {
      list: () => current().events.list(),
      listBySubmission: (id) => current().events.listBySubmission(id),
      append: (event) => write((s) => s.events.append(event)),
      deleteManual: (id) => write((s) => s.events.deleteManual(id)),
    },
    snapshots: {
      list: () => current().snapshots.list(),
      listBySubmission: (id) => current().snapshots.listBySubmission(id),
      append: (snapshot) => write((s) => s.snapshots.append(snapshot)),
    },
    recordObservation: (observation) => write((s) => s.recordObservation(observation)),
    exportData: () => current().exportData(),
    importData: (data) => write((s) => s.importData(data)),
    clear: () => write((s) => s.clear()),
  };
}

export const store = createAppStore();

/**
 * Ask the browser not to evict PaperTrack's data under storage pressure.
 * Browsers may grant or deny this silently; data is stored either way.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (store.mode === 'server') return false;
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
