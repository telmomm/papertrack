import {
  createManualEvent,
  DomainValidationError,
  getPublisher,
  PUBLISHERS,
  type Publisher,
  trackSubmission,
} from '@papertrack/domain';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { BookmarkletInstructions } from '../import/BookmarkletLink.tsx';
import { Button } from '../../components/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/Field.tsx';
import { Card, Loading, PageHeader } from '../../components/Layout.tsx';
import { useManuscripts } from '../../data/hooks.ts';
import { requestPersistentStorage, store } from '../../data/store.ts';
import { manuscriptLabel } from '../../data/summaries.ts';
import { connectorFor, refreshSubmission } from '../../data/tracking.ts';
import { todayIsoDate } from '../../lib/dates.ts';

const PORTAL_NAMES: Record<string, string> = {
  ieee: 'ScholarOne (IEEE)',
  'springer-nature': 'SNAPP or Editorial Manager (Springer Nature)',
};

const METHOD_LABEL: Record<Publisher['trackingMethod'], string> = {
  tracking_url: 'Tracking link',
  portal_capture: 'Sign-in portal',
  manual: 'Manual',
};

/**
 * The main entry point: start following a submission. The user picks the
 * publisher first, and the form asks for what that publisher offers (a
 * tracking link, a portal capture, or nothing). Manuscripts are implicit.
 */
export function TrackSubmissionPage() {
  const manuscripts = useManuscripts();
  const [params] = useSearchParams();
  if (manuscripts === undefined) return <Loading />;
  const preselected = params.get('manuscript');
  const linkedId = manuscripts.some((m) => m.id === preselected) ? preselected : null;
  return <TrackSubmissionForm manuscripts={manuscripts} initialManuscriptId={linkedId} />;
}

function TrackSubmissionForm({
  manuscripts,
  initialManuscriptId,
}: {
  manuscripts: NonNullable<ReturnType<typeof useManuscripts>>;
  initialManuscriptId: string | null;
}) {
  const navigate = useNavigate();
  const [publisherId, setPublisherId] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [manuscriptId, setManuscriptId] = useState(initialManuscriptId ?? '');
  const [title, setTitle] = useState('');
  const [journalName, setJournalName] = useState('');
  const [submissionReference, setSubmissionReference] = useState('');
  const [submittedAt, setSubmittedAt] = useState(todayIsoDate());
  const [recordReceivedEvent, setRecordReceivedEvent] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const publisher = getPublisher(publisherId);
  /** Journal, title and status will be read from the link: ask for nothing else. */
  const usesLink = publisher?.trackingMethod === 'tracking_url';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!publisher) {
      setFieldErrors({ publisherId: 'Choose a publisher.' });
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setFormError(null);
    try {
      const tracked = trackSubmission(
        usesLink
          ? { publisherId: publisher.id, trackingUrl, manuscriptId: manuscriptId || null }
          : {
              publisherId: publisher.id,
              manuscriptId: manuscriptId || null,
              title,
              journalName,
              submissionReference,
              submittedAt: submittedAt || null,
            },
      );
      await store.submissions.putTracked(tracked);
      void requestPersistentStorage();
      if (connectorFor(tracked.submission)) {
        // First check right away; if it fails, the submission page shows why and offers a retry.
        await refreshSubmission(tracked.submission.id).catch(() => undefined);
      }
      if (!usesLink && recordReceivedEvent) {
        await store.events.append(
          createManualEvent({
            submissionId: tracked.submission.id,
            eventType: 'submission_received',
            occurredAt: tracked.submission.submittedAt,
          }),
        );
      }
      await navigate(`/submissions/${tracked.submission.id}`, { replace: true });
    } catch (error) {
      if (error instanceof DomainValidationError) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError('The submission could not be saved. Is local storage available?');
      }
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Track a submission" title="Where did you submit?" />
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6" noValidate>
        <Card className="p-6 sm:p-8">
          <fieldset>
            <legend className="text-sm font-semibold">Publisher</legend>
            <div
              className="mt-3 grid gap-2 sm:grid-cols-2"
              aria-describedby={fieldErrors.publisherId ? 'publisher-error' : undefined}
            >
              {PUBLISHERS.map((option) => (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-brand-teal ${
                    option.id === publisherId
                      ? 'border-brand-navy bg-brand-light-blue'
                      : 'border-[#dce8ee] hover:bg-brand-paper'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="publisherId"
                      value={option.id}
                      checked={option.id === publisherId}
                      onChange={() => {
                        setPublisherId(option.id);
                        setFieldErrors({});
                      }}
                      className="size-4 accent-brand-navy"
                    />
                    <span className="font-semibold">{option.name}</span>
                  </span>
                  <span className="text-xs text-brand-slate">
                    {METHOD_LABEL[option.trackingMethod]}
                  </span>
                </label>
              ))}
            </div>
            {fieldErrors.publisherId && (
              <p id="publisher-error" className="mt-2 text-xs font-medium text-red-700">
                {fieldErrors.publisherId}
              </p>
            )}
          </fieldset>

          {publisher && (
            <div className="mt-6 space-y-4 border-t border-[#e6eff3] pt-6">
              <p className="text-sm text-brand-slate">{publisher.guidance}</p>
              {publisher.trackingMethod === 'tracking_url' && (
                <TextField
                  label="Tracking link"
                  name="trackingUrl"
                  required
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://…"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                  error={fieldErrors.trackingUrl}
                  hint="It stays in this browser and is shown only by its domain."
                />
              )}
              {usesLink && manuscripts.length > 0 && (
                <PaperSelect
                  manuscripts={manuscripts}
                  value={manuscriptId}
                  onChange={setManuscriptId}
                />
              )}
              {publisher.trackingMethod === 'portal_capture' && (
                <div className="space-y-3 rounded-lg bg-brand-paper px-4 py-3 text-sm">
                  <BookmarkletInstructions portal={PORTAL_NAMES[publisher.id] ?? 'the portal'} />
                  <p>
                    Or{' '}
                    <Link to="/import" className="font-semibold underline">
                      paste the page
                    </Link>
                    . Reading {PORTAL_NAMES[publisher.id] ?? 'this portal'} is still in development;
                    meanwhile you can add the submission below and record changes by hand.
                  </p>
                </div>
              )}
            </div>
          )}
        </Card>

        {publisher && !usesLink && (
          <Card className="space-y-5 p-6 sm:p-8">
            <div>
              <h2 className="text-sm font-bold">Details</h2>
              <p className="mt-1 text-xs text-brand-slate">
                All optional. Add what you know now; you can edit it later.
              </p>
            </div>
            {manuscripts.length > 0 && (
              <PaperSelect
                manuscripts={manuscripts}
                value={manuscriptId}
                onChange={setManuscriptId}
              />
            )}
            {!manuscriptId && (
              <TextField
                label="Manuscript title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                error={fieldErrors.title}
              />
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Journal"
                name="journalName"
                value={journalName}
                onChange={(e) => setJournalName(e.target.value)}
                error={fieldErrors.journalName}
              />
              <TextField
                label="Manuscript number"
                name="submissionReference"
                value={submissionReference}
                onChange={(e) => setSubmissionReference(e.target.value)}
                error={fieldErrors.submissionReference}
              />
              <TextField
                label="Submission date"
                name="submittedAt"
                type="date"
                value={submittedAt}
                onChange={(e) => setSubmittedAt(e.target.value)}
                error={fieldErrors.submittedAt}
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-brand-navy"
                checked={recordReceivedEvent}
                onChange={(e) => setRecordReceivedEvent(e.target.checked)}
              />
              <span>
                Add <strong>Submission received</strong> to the timeline
                {submittedAt ? ' on the submission date' : ' (date not specified)'}
              </span>
            </label>
          </Card>
        )}

        {formError && <FormError>{formError}</FormError>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>
            {saving && usesLink
              ? `Checking with ${publisher?.name ?? 'the publisher'}…`
              : 'Start tracking'}
          </Button>
          <Button variant="secondary" onClick={() => void navigate(-1)} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}

function PaperSelect({
  manuscripts,
  value,
  onChange,
}: {
  manuscripts: NonNullable<ReturnType<typeof useManuscripts>>;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <SelectField
      label="Manuscript"
      name="manuscriptId"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      hint="Choose an existing manuscript if this is a resubmission to another journal."
    >
      <option value="">A new manuscript</option>
      {manuscripts.map((m) => (
        <option key={m.id} value={m.id}>
          Same manuscript as: {manuscriptLabel(m)}
        </option>
      ))}
    </SelectField>
  );
}
