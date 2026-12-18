import { DomainValidationError, parseExport } from '@papertrack/domain';
import { RemoteStoreError } from '@papertrack/storage-remote';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  backupFileName,
  downloadJson,
  InvalidJsonFileError,
  readJsonFile,
} from '../../data/file-transfer.ts';
import { useConfirm } from '../../app/confirm-context.ts';
import { createSampleData } from '../../data/sample-data.ts';
import { useSession } from '../../data/session.ts';
import { isStoragePersistent, requestPersistentStorage, store } from '../../data/store.ts';

interface Counts {
  manuscripts: number;
  submissions: number;
  events: number;
}

interface StorageOverview {
  counts: Counts;
  persistent: boolean;
}

type Status = { kind: 'success' | 'error'; text: string } | null;

async function loadStorageOverview(): Promise<StorageOverview> {
  const [manuscripts, submissions, events, persistent] = await Promise.all([
    store.manuscripts.list(),
    store.submissions.list(),
    store.events.list(),
    isStoragePersistent(),
  ]);
  return {
    counts: {
      manuscripts: manuscripts.length,
      submissions: submissions.length,
      events: events.length,
    },
    persistent,
  };
}

function describeError(error: unknown): string {
  if (
    error instanceof DomainValidationError ||
    error instanceof InvalidJsonFileError ||
    error instanceof RemoteStoreError
  ) {
    return error.message;
  }
  return 'Something went wrong while accessing local storage. Your data was not changed.';
}

const buttonBase =
  'rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-teal';
const primaryButton = `${buttonBase} bg-brand-navy text-white hover:bg-brand-navy-light`;
const secondaryButton = `${buttonBase} border border-[#c9dbe4] bg-white text-brand-navy hover:bg-brand-light-blue`;
const dangerButton = `${buttonBase} border border-red-200 bg-white text-red-700 hover:bg-red-50`;

/**
 * Shows what PaperTrack stores (in this browser, or in the signed-in user's
 * account) and lets the user back it up, restore it or delete it.
 */
export function LocalDataPanel() {
  const { state: session } = useSession();
  const inAccount = session.status === 'ready' && session.user !== null;
  const [overview, setOverview] = useState<StorageOverview | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  /** Bumped after every action to reload the overview. */
  const [reloadToken, setReloadToken] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();

  useEffect(() => {
    let cancelled = false;
    loadStorageOverview().then(
      (result) => {
        if (!cancelled) setOverview(result);
      },
      () => {
        if (!cancelled) {
          setStatus({
            kind: 'error',
            text: 'Local storage (IndexedDB) is not available in this browser or mode.',
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reloadToken, inAccount]);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setStatus(null);
    try {
      const message = await action();
      if (message) setStatus({ kind: 'success', text: message });
    } catch (error) {
      setStatus({ kind: 'error', text: describeError(error) });
    } finally {
      setBusy(false);
      setReloadToken((token) => token + 1);
    }
  }

  const counts = overview?.counts ?? null;
  const persistent = overview?.persistent ?? null;

  const handleExport = () =>
    run(async () => {
      downloadJson(backupFileName(), await store.exportData());
      return 'Backup downloaded.';
    });

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run(async () => {
      const backup = parseExport(await readJsonFile(file));
      const { manuscripts, submissions, events } = backup.data;
      const confirmed = await confirm({
        title: inAccount
          ? 'Replace all data in your account with this backup?'
          : 'Replace all local data with this backup?',
        body: (
          <>
            Backup from {new Date(backup.exportedAt).toLocaleString()}: {manuscripts.length}{' '}
            manuscripts, {submissions.length} submissions, {events.length} events.
            <br />
            <strong>
              {inAccount
                ? 'The data in your account will be permanently replaced.'
                : 'Your current local data will be permanently replaced.'}
            </strong>
          </>
        ),
        confirmLabel: 'Replace data',
        tone: 'danger',
      });
      if (!confirmed) return null;
      const summary = await store.importData(backup.data);
      await requestPersistentStorage();
      return `Backup restored: ${summary.manuscripts} manuscripts, ${summary.submissions} submissions, ${summary.events} events.`;
    });
  };

  const handleLoadSample = () =>
    run(async () => {
      await store.importData(createSampleData());
      await requestPersistentStorage();
      return 'Example data loaded. All of it is fictitious.';
    });

  const handleDelete = () =>
    run(async () => {
      const confirmed = await confirm({
        title: inAccount
          ? 'Delete all PaperTrack data in your account?'
          : 'Delete all PaperTrack data in this browser?',
        body: 'This cannot be undone. Export a backup first if you may need it.',
        confirmLabel: 'Delete everything',
        tone: 'danger',
      });
      if (!confirmed) return null;
      await store.clear();
      return inAccount ? 'All data in your account deleted.' : 'All local data deleted.';
    });

  const isEmpty = counts !== null && counts.manuscripts === 0;

  return (
    <section
      aria-labelledby="local-data-heading"
      className="rounded-2xl border border-[#dce8ee] bg-white p-6 sm:p-8"
    >
      <p className="text-xs font-extrabold tracking-[0.12em] text-brand-teal uppercase">
        Your data
      </p>
      <h2 id="local-data-heading" className="mt-2 text-2xl font-bold">
        {inAccount ? 'Stored in your account' : 'Stored only in this browser'}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-brand-slate">
        {inAccount
          ? 'Your manuscripts are kept in your PaperTrack account, so you see them wherever you sign in. Export a backup whenever you like: tracking links are sealed, so a backup records only their site.'
          : "PaperTrack keeps your manuscripts in this browser's local storage (IndexedDB). Export a backup to move your data to another browser or device."}
      </p>

      <dl className="mt-6 grid grid-cols-3 gap-3 sm:max-w-md">
        {(
          [
            ['Manuscripts', counts?.manuscripts],
            ['Submissions', counts?.submissions],
            ['Events', counts?.events],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-brand-paper px-4 py-3">
            <dt className="text-xs text-brand-slate">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{value ?? '–'}</dd>
          </div>
        ))}
      </dl>

      {!inAccount && persistent !== null && (
        <p className="mt-3 text-xs text-brand-slate">
          {persistent
            ? 'The browser has granted persistent storage: data will not be evicted automatically.'
            : 'Storage is best-effort: the browser may evict data under heavy storage pressure. Keep a backup.'}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          className={primaryButton}
          onClick={handleExport}
          disabled={busy || counts === null}
        >
          Export backup
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => fileInput.current?.click()}
          disabled={busy || counts === null}
        >
          Import backup…
        </button>
        {isEmpty && (
          <button
            type="button"
            className={secondaryButton}
            onClick={handleLoadSample}
            disabled={busy}
          >
            Load example data
          </button>
        )}
        <button
          type="button"
          className={dangerButton}
          onClick={handleDelete}
          disabled={busy || counts === null || isEmpty}
        >
          {inAccount ? 'Delete all data in your account' : 'Delete all local data'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleImportFile}
        />
      </div>

      <p
        role="status"
        aria-live="polite"
        className={`mt-4 min-h-5 text-sm ${status?.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}
      >
        {status?.text}
      </p>
    </section>
  );
}
