import { DomainValidationError, type Manuscript, type ManuscriptInput } from '@papertrack/domain';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { FormError, TextAreaField, TextField } from '../../components/Field.tsx';
import { Card } from '../../components/Layout.tsx';

/**
 * Create or edit a manuscript. `onSubmit` builds and stores the entity; domain
 * validation errors are shown next to the matching fields.
 */
export function ManuscriptForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Manuscript;
  submitLabel: string;
  onSubmit: (input: ManuscriptInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [shortTitle, setShortTitle] = useState(initial?.shortTitle ?? '');
  const [authors, setAuthors] = useState(initial?.authors.join('\n') ?? '');
  const [doi, setDoi] = useState(initial?.doi ?? '');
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
        title,
        shortTitle,
        authors: authors
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        doi,
      });
    } catch (error) {
      if (error instanceof DomainValidationError) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError('The manuscript could not be saved. Is local storage available?');
      }
      setSaving(false);
    }
  }

  return (
    <Card className="p-6 sm:p-8">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <TextField
          label="Title"
          name="title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={fieldErrors.title}
          autoFocus
        />
        <TextField
          label="Short title"
          name="shortTitle"
          value={shortTitle}
          onChange={(e) => setShortTitle(e.target.value)}
          error={fieldErrors.shortTitle}
          hint="Used in lists and on the dashboard."
        />
        <TextAreaField
          label="Authors"
          name="authors"
          value={authors}
          onChange={(e) => setAuthors(e.target.value)}
          error={fieldErrors.authors}
          hint="One per line. Only record what you need."
        />
        <TextField
          label="DOI"
          name="doi"
          value={doi}
          onChange={(e) => setDoi(e.target.value)}
          error={fieldErrors.doi}
          placeholder="10.1234/example"
        />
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
