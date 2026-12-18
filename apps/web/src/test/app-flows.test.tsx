import { createManualEvent, createManuscript, createSubmission } from '@papertrack/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { store } from '../data/store.ts';
import { renderApp } from './render-app.tsx';

beforeEach(async () => {
  await store.clear();
});

async function seedSubmission() {
  const manuscript = createManuscript({ title: 'Seeded manuscript', shortTitle: 'Seeded' });
  await store.manuscripts.put(manuscript);
  const submission = createSubmission(manuscript.id, {
    journalName: 'Journal of Tests',
    submittedAt: '2026-01-10',
  });
  await store.submissions.put(submission);
  return { manuscript, submission };
}

describe('first run', () => {
  it('welcomes a new user without requiring an account', async () => {
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: /track your scientific manuscripts/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your first manuscript' })).toBeInTheDocument();
  });

  it('can load fictitious example data', async () => {
    const { user } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Explore with example data' }));
    expect(
      await screen.findByRole('heading', { name: 'Your submissions at a glance' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Microscopy segmentation').length).toBeGreaterThan(0);
  });
});

describe('managing manuscripts and submissions', () => {
  it('creates a manuscript, validating the title', async () => {
    const { user, router } = renderApp('/manuscripts/new');

    await user.click(await screen.findByRole('button', { name: 'Create manuscript' }));
    expect(await screen.findByText('This field is required.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Graph neural networks for ECG');
    await user.type(screen.getByLabelText(/Authors/), 'A. Researcher{enter}B. Colleague');
    await user.click(screen.getByRole('button', { name: 'Create manuscript' }));

    expect(
      await screen.findByRole('heading', { name: 'Graph neural networks for ECG' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A. Researcher, B. Colleague')).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/manuscripts\/[\w-]+$/);
    expect(await store.manuscripts.list()).toHaveLength(1);
  });

  it('edits a manuscript', async () => {
    const { manuscript } = await seedSubmission();
    const { user, router } = renderApp(`/manuscripts/${manuscript.id}/edit`);

    const title = await screen.findByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Renamed manuscript');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    // The edit page header updates live before navigating; wait for the detail page.
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/manuscripts/${manuscript.id}`),
    );
    expect(await screen.findByRole('heading', { name: 'Renamed manuscript' })).toBeInTheDocument();
    expect((await store.manuscripts.get(manuscript.id))?.revision).toBe(1);
  });

  it('adds several submissions to one manuscript', async () => {
    const { manuscript } = await seedSubmission();
    const { user } = renderApp(`/manuscripts/${manuscript.id}/submissions/new`);

    await user.type(await screen.findByLabelText('Journal'), 'Second Journal');
    await user.click(screen.getByRole('button', { name: 'Create submission' }));

    // Lands on the new submission, with the "received" event already on the timeline.
    expect(await screen.findByRole('heading', { name: 'Second Journal' })).toBeInTheDocument();
    expect(await screen.findAllByText('Submission received')).not.toHaveLength(0);
    expect(await store.submissions.listByManuscript(manuscript.id)).toHaveLength(2);
  });

  it('deletes a manuscript after confirmation, with its submissions', async () => {
    const { manuscript } = await seedSubmission();
    const { user, router } = renderApp(`/manuscripts/${manuscript.id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this manuscript?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete manuscript' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/manuscripts'));
    expect(await screen.findByText('No manuscripts yet')).toBeInTheDocument();
    expect(await store.submissions.list()).toEqual([]);
  });

  it('keeps everything when deletion is cancelled', async () => {
    const { manuscript } = await seedSubmission();
    const { user } = renderApp(`/manuscripts/${manuscript.id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(await store.manuscripts.get(manuscript.id)).toBeDefined();
  });

  it('shows a not-found state for unknown ids', async () => {
    renderApp('/submissions/does-not-exist');
    expect(await screen.findByText('This submission does not exist')).toBeInTheDocument();
  });
});

describe('editorial timeline', () => {
  it('records a manual event and marks it as manual', async () => {
    const { submission } = await seedSubmission();
    const { user } = renderApp(`/submissions/${submission.id}`);

    await user.click(await screen.findByRole('button', { name: 'Record the first event' }));
    await user.selectOptions(screen.getByLabelText('Status'), 'editor_assigned');
    await user.click(screen.getByRole('button', { name: 'Add to timeline' }));

    expect(await screen.findAllByText('Editor assigned')).not.toHaveLength(0);
    expect(screen.getByText('Manual')).toBeInTheDocument();
    const [event] = await store.events.listBySubmission(submission.id);
    expect(event).toMatchObject({
      eventType: 'editor_assigned',
      sourceType: 'manual_user_input',
      confidence: 'manual',
    });
  });

  it('keeps an unmapped status as written instead of inventing one', async () => {
    const { submission } = await seedSubmission();
    const { user } = renderApp(`/submissions/${submission.id}`);

    await user.click(await screen.findByRole('button', { name: 'Record the first event' }));
    await user.selectOptions(screen.getByLabelText('Status'), '__other__');
    await user.click(screen.getByRole('button', { name: 'Add to timeline' }));
    expect(
      await screen.findByText('Describe the status as the portal shows it.'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Status as shown by the portal/),
      'Awaiting AE Assignment',
    );
    await user.click(screen.getByRole('button', { name: 'Add to timeline' }));

    // Both the current status and the timeline show the raw wording, flagged as not mapped.
    expect(await screen.findAllByText('“Awaiting AE Assignment”')).toHaveLength(2);
    expect(screen.getAllByText('· not mapped')).toHaveLength(2);
    const [event] = await store.events.listBySubmission(submission.id);
    expect(event).toMatchObject({ eventType: null, rawStatus: 'Awaiting AE Assignment' });
  });

  it('lets the user delete a manual entry', async () => {
    const { submission } = await seedSubmission();
    await store.events.append(
      createManualEvent({ submissionId: submission.id, eventType: 'decision_pending' }),
    );
    const { user } = renderApp(`/submissions/${submission.id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete entry' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete entry' }),
    );

    expect(await screen.findByText('No events recorded yet')).toBeInTheDocument();
  });
});
