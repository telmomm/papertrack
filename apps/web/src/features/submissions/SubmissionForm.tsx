import {
  DomainValidationError,
  isRedactedTrackingUrl,
  linkHost,
  PUBLISHERS,
  type Submission,
  type SubmissionInput,
} from '@papertrack/domain';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/Field.tsx';
import { Card } from '../../components/Layout.tsx';
import { store } from '../../data/store.ts';
import { todayIsoDate } from '../../lib/dates.ts';
import { PLATFORMS } from './catalog.ts';

export interface SubmissionFormValues {
  input: SubmissionInput;
  /** Only offered when creating: also record a "Submission received" event. */
  recordReceivedEvent: boolean;
}

export function SubmissionForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Submission;
  submitLabel: string;
  onSubmit: (values: SubmissionFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const isNew = initial === undefined;
  const [journalName, setJournalName] = useState(initial?.journalName ?? '');
  const [submissionReference, setSubmissionReference] = useState(
    initial?.submissionReference ?? '',
  );
  const [submittedAt, setSubmittedAt] = useState(
    initial ? (initial.submittedAt?.slice(0, 10) ?? '') : todayIsoDate(),
  );
  const [publisherId, setPublisherId] = useState(initial?.publisherId ?? '');
  const [platformId, setPlatformId] = useState(initial?.platformId ?? '');
  // On the server the link is sealed: the form gets it redacted and cannot show it.
  const sealedLink = isRedactedTrackingUrl(initial?.trackingUrl) ? initial?.trackingUrl : null;
  const [trackingUrl, setTrackingUrl] = useState(sealedLink ? '' : (initial?.trackingUrl ?? ''));
  const [removeSealedLink, setRemoveSealedLink] = useState(false);
  const [recordReceivedEvent, setRecordReceivedEvent] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFieldErrors({});
    setFormError(null);
    try {
      await onSubmit({
        input: {
          journalName,
          submissionReference,
          submittedAt: submittedAt || null,
          publisherId: publisherId || null,
          platformId: platformId || null,
          trackingUrl: trackingUrl.trim() || (removeSealedLink ? null : (sealedLink ?? null)),
        },
        recordReceivedEvent: isNew && recordReceivedEvent,
      });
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
    <Card className="p-6 sm:p-8">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <TextField
          label="Journal"
          name="journalName"
          value={journalName}
          onChange={(e) => setJournalName(e.target.value)}
          error={fieldErrors.journalName}
          autoFocus
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Manuscript number"
            name="submissionReference"
            value={submissionReference}
            onChange={(e) => setSubmissionReference(e.target.value)}
            error={fieldErrors.submissionReference}
            hint="The reference the journal assigned, e.g. JBI-D-26-00123."
          />
          <TextField
            label="Submission date"
            name="submittedAt"
            type="date"
            value={submittedAt}
            onChange={(e) => setSubmittedAt(e.target.value)}
            error={fieldErrors.submittedAt}
          />
          <SelectField
            label="Publisher"
            name="publisherId"
            value={publisherId}
            onChange={(e) => setPublisherId(e.target.value)}
            error={fieldErrors.publisherId}
          >
            <option value="">Not specified</option>
            {PUBLISHERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Submission platform"
            name="platformId"
            value={platformId}
            onChange={(e) => setPlatformId(e.target.value)}
            error={fieldErrors.platformId}
          >
            <option value="">Not specified</option>
            {PLATFORMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField
          label="Tracking link"
          name="trackingUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://…"
          value={trackingUrl}
          onChange={(e) => setTrackingUrl(e.target.value)}
          error={fieldErrors.trackingUrl}
          hint={
            sealedLink
              ? `A link to ${linkHost(sealedLink) ?? 'the publisher'} is saved, sealed: nobody can see it, not even you. Paste a new one to replace it.`
              : store.mode === 'server'
                ? 'Personal link from the publisher. It is sealed on the PaperTrack server: only the checker can read it.'
                : 'Personal link from the publisher. It stays in this browser.'
          }
        />
        {sealedLink && !trackingUrl.trim() && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand-navy"
              checked={removeSealedLink}
              onChange={(e) => setRemoveSealedLink(e.target.checked)}
            />
            <span>Remove the saved tracking link</span>
          </label>
        )}
        {isNew && (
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
        )}
        {formError && <FormError>{formError}</FormError>}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="submit" disabled={saving}>
            {submitLabel}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
