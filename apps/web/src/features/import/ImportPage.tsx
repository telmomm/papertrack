import {
  captureFromMessage,
  captureFromPaste,
  type PortalCapture,
  PortalFormatError,
  PORTAL_READERS,
  type PortalReader,
  readCapture,
  READY_MESSAGE,
} from '@papertrack/portal-capture';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '../../components/Button.tsx';
import { FormError, TextAreaField } from '../../components/Field.tsx';
import { Card, PageHeader } from '../../components/Layout.tsx';
import { applyCaptured, type ImportCandidate, matchCaptured } from '../../data/portal-import.ts';
import { submissionLabel } from '../../data/summaries.ts';
import { formatDate } from '../../lib/dates.ts';
import { BookmarkletInstructions } from './BookmarkletLink.tsx';

interface Preview {
  reader: PortalReader;
  capturedAt: string;
  candidates: ImportCandidate[];
}

/**
 * Receives a portal capture (from the bookmarklet, or pasted), shows what was
 * found and stores it only after confirmation. The captured text lives only
 * in memory and is dropped as soon as it is read.
 */
export function ImportPage({ readers = PORTAL_READERS }: { readers?: readonly PortalReader[] }) {
  const navigate = useNavigate();
  const [pasted, setPasted] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const read = useCallback(
    async (capture: PortalCapture) => {
      setError(null);
      try {
        const reading = readCapture(capture, readers);
        const candidates = await matchCaptured(reading.reader, reading.submissions);
        setPreview({ reader: reading.reader, capturedAt: capture.capturedAt, candidates });
        setSelected(new Set(candidates.map((_, index) => index)));
        setPasted('');
      } catch (e) {
        setPreview(null);
        setError(
          e instanceof PortalFormatError ? e.message : 'The page could not be read. Try again.',
        );
      }
    },
    [readers],
  );

  // Bookmarklet: tell the portal tab we are ready, then accept one capture from it.
  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== opener) return;
      const capture = captureFromMessage(event.data, event.origin);
      if (capture) {
        window.removeEventListener('message', onMessage);
        void read(capture);
      }
    };
    window.addEventListener('message', onMessage);
    // The ready signal carries no data, so any origin may receive it.
    opener.postMessage(READY_MESSAGE, '*');
    return () => window.removeEventListener('message', onMessage);
  }, [read]);

  function handlePaste(event: FormEvent) {
    event.preventDefault();
    if (pasted.trim()) void read(captureFromPaste(pasted));
  }

  async function handleConfirm() {
    if (!preview) return;
    setSaving(true);
    try {
      const chosen = preview.candidates.filter((_, index) => selected.has(index));
      await applyCaptured(preview.reader, chosen, preview.capturedAt);
      await navigate('/', { replace: true });
    } catch {
      setError('The submissions could not be saved. Is local storage available?');
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Import from a portal"
        title="Send PaperTrack what your portal shows"
        description="For portals that require signing in. PaperTrack reads the page in this browser, shows you what it found, and saves nothing until you confirm. The page itself is not kept."
      />

      {preview ? (
        <Card className="p-6">
          <h2 className="font-bold">
            {preview.candidates.length} submission
            {preview.candidates.length === 1 ? '' : 's'} found in {preview.reader.portalName}
          </h2>
          <ul className="mt-4 divide-y divide-[#e6eff3]">
            {preview.candidates.map(({ item, existing }, index) => (
              <li key={index}>
                <label className="flex cursor-pointer items-start gap-3 py-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-brand-navy"
                    checked={selected.has(index)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(index);
                      else next.delete(index);
                      setSelected(next);
                    }}
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-semibold">
                      {item.title ?? item.reference ?? 'Untitled submission'}
                    </span>
                    <span className="block text-brand-slate">
                      {[item.reference, item.journalName].filter(Boolean).join(' · ')}
                    </span>
                    <span className="mt-1 block">
                      Status: <strong>{item.rawStatus ?? 'not shown'}</strong>
                      {item.statusDate && ` since ${formatDate(item.statusDate)}`}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-brand-paper px-2 py-0.5 text-xs">
                    {existing ? `Update ${submissionLabel(existing)}` : 'New'}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {error && <FormError>{error}</FormError>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void handleConfirm()} disabled={saving || selected.size === 0}>
              Save {selected.size} submission{selected.size === 1 ? '' : 's'}
            </Button>
            <Button variant="secondary" onClick={() => setPreview(null)} disabled={saving}>
              Discard
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {error && <FormError>{error}</FormError>}
          <Card className="p-6">
            <h2 className="font-bold">Option 1 · Bookmark (desktop)</h2>
            <div className="mt-3">
              <BookmarkletInstructions portal="your journal’s portal" />
            </div>
          </Card>
          <Card className="p-6">
            <h2 className="font-bold">Option 2 · Paste the page</h2>
            <form onSubmit={handlePaste} className="mt-3 space-y-3">
              <TextAreaField
                label="Page content"
                name="pasted"
                rows={6}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                hint="In the portal, open your list of submissions, select all (Ctrl/⌘ + A), copy (Ctrl/⌘ + C) and paste here."
              />
              <Button type="submit" disabled={!pasted.trim()}>
                Read page
              </Button>
            </form>
          </Card>
          <p className="text-sm text-brand-slate">
            Supported portals:{' '}
            {readers.length > 0
              ? readers.map((r) => r.portalName).join(', ')
              : 'none yet — ScholarOne (IEEE) and SNAPP (Springer Nature) are in development.'}{' '}
            <Link to="/track" className="underline">
              Track a submission another way
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
