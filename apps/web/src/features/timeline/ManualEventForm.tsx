import {
  createManualEvent,
  DomainValidationError,
  isNormalizedEventType,
} from '@papertrack/domain';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { FormError, SelectField, TextAreaField, TextField } from '../../components/Field.tsx';
import { store } from '../../data/store.ts';
import { todayIsoDate } from '../../lib/dates.ts';
import { STATUS_GROUPS, STATUS_META } from '../status/status-meta.ts';

const OTHER = '__other__';

/** Record an editorial event by hand. */
export function ManualEventForm({
  submissionId,
  onDone,
}: {
  submissionId: string;
  onDone: () => void;
}) {
  const [eventType, setEventType] = useState('');
  const [rawStatus, setRawStatus] = useState('');
  const [occurredAt, setOccurredAt] = useState(todayIsoDate());
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isOther = eventType === OTHER;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    if (eventType === '') {
      setFieldErrors({ eventType: 'Choose a status, or “Other” to describe it.' });
      return;
    }
    if (isOther && rawStatus.trim() === '') {
      setFieldErrors({ rawStatus: 'Describe the status as the portal shows it.' });
      return;
    }
    setSaving(true);
    try {
      await store.events.append(
        createManualEvent({
          submissionId,
          eventType: isNormalizedEventType(eventType) ? eventType : null,
          rawStatus,
          occurredAt: occurredAt || null,
          note,
        }),
      );
      onDone();
    } catch (error) {
      if (error instanceof DomainValidationError) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError('The event could not be saved. Is local storage available?');
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
      <SelectField
        label="Status"
        name="eventType"
        required
        value={eventType}
        onChange={(e) => setEventType(e.target.value)}
        error={fieldErrors.eventType}
        autoFocus
      >
        <option value="" disabled>
          Choose…
        </option>
        {STATUS_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.types.map((type) => (
              <option key={type} value={type}>
                {STATUS_META[type].label}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={OTHER}>Other — none of these fits</option>
      </SelectField>
      <TextField
        label={isOther ? 'Status as shown by the portal' : 'Wording shown by the portal'}
        name="rawStatus"
        required={isOther}
        value={rawStatus}
        onChange={(e) => setRawStatus(e.target.value)}
        error={fieldErrors.rawStatus}
        placeholder="e.g. Under Review, Required Reviews Completed"
        hint={
          isOther
            ? 'It will be kept exactly as written and shown as “not mapped”.'
            : 'Keeping the original wording helps when portals use their own terms.'
        }
      />
      <div>
        <TextField
          label="Date"
          name="occurredAt"
          type="date"
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
          error={fieldErrors.occurredAt}
          hint="Clear it if you do not know when it happened."
        />
      </div>
      <TextAreaField
        label="Note"
        name="note"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={fieldErrors.note}
      />
      {formError && <FormError>{formError}</FormError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          Add to timeline
        </Button>
        <Button variant="secondary" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
