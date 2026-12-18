import { createManualEvent, createManuscript, createSubmission } from '@papertrack/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../data/store.ts';
import { renderApp } from './render-app.tsx';

beforeEach(async () => {
  await store.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Fictitious answer of Elsevier's tracker API (same shape as the real one). */
const elsevierTracker = {
  CorrespondingAuthor: 'Ada Example',
  FirstAuthor: 'Ada Example',
  JournalName: 'Journal of Example Studies',
  ManuscriptTitle: 'An example manuscript',
  PubdNumber: 'JEXAMPLE-D-26-00001',
  Status: 3,
  SubmissionDate: 1790000000,
  LastUpdated: 1791000000,
  LatestRevisionNumber: 0,
  ReviewSummary: {
    ReviewsCompleted: '0',
    ReviewInvitationsAccepted: '1',
    ReviewInvitationsSent: '2+',
  },
};

/**
 * Stubs the network: publisher calls get `body`; PaperTrack's own API is
 * absent (browser-only mode). Returns the mock of publisher calls only.
 */
function stubFetch(status: number, body: unknown = elsevierTracker) {
  const publisher = vi.fn(
    async (_input: RequestInfo | URL) => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).startsWith('/api/') ? new Response(null, { status: 404 }) : publisher(input),
    ),
  );
  return publisher;
}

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
      await screen.findByRole('heading', { name: /track your manuscript submissions/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Track your first submission' })).toBeInTheDocument();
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
  it('tracks an Elsevier submission from its link and fills everything from Elsevier', async () => {
    const fetch = stubFetch(200);
    const { user, router } = renderApp('/track');

    await user.click(await screen.findByRole('button', { name: 'Start tracking' }));
    expect(await screen.findByText('Choose a publisher.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Elsevier/ }));
    // Only the link is asked for: journal, title and status come from it.
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));
    expect(await screen.findByText('Paste your Elsevier tracking link.')).toBeInTheDocument();

    const link = screen.getByRole('textbox', { name: /Tracking link/ });
    await user.type(link, 'https://example.com/track');
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));
    expect(await screen.findByText('This is not an Elsevier tracking link.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    await user.clear(link);
    await user.type(
      link,
      'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-0000005ec4e7',
    );
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));

    await screen.findByRole('heading', { level: 1, name: 'Journal of Example Studies' });
    expect(router.state.location.pathname).toMatch(/^\/submissions\/[\w-]+$/);
    expect(fetch).toHaveBeenCalledTimes(1);

    const timeline = screen.getByRole('list', { name: 'Editorial timeline' });
    expect(within(timeline).getByText('Submission received')).toBeInTheDocument();
    expect(within(timeline).getByText('Under review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'An example manuscript' })).toBeInTheDocument();
    expect(screen.getByText('JEXAMPLE-D-26-00001')).toBeInTheDocument();
    const activity = await screen.findByLabelText('Reviewer activity');
    expect(within(activity).getByText('2+')).toBeInTheDocument();

    // Only the host of the tracking link is shown, never the token; author names are not kept.
    expect(screen.getAllByText(/track\.authorhub\.elsevier\.com/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/5ec4e7/)).not.toBeInTheDocument();
    expect(JSON.stringify(await store.exportData())).not.toContain('Ada Example');
  });

  it('shows why a check failed and lets the user retry', async () => {
    stubFetch(404);
    const { user } = renderApp('/track');
    await user.click(await screen.findByRole('radio', { name: /Elsevier/ }));
    await user.type(
      screen.getByRole('textbox', { name: /Tracking link/ }),
      'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000404',
    );
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));

    expect(await screen.findByText(/does not recognize this tracking link/)).toBeInTheDocument();
    stubFetch(200);
    await user.click(screen.getByRole('button', { name: 'Check now' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Journal of Example Studies' }),
    ).toBeInTheDocument();
  });

  it('tracks a portal-based submission with optional details', async () => {
    const { user } = renderApp('/track');

    await user.click(await screen.findByRole('radio', { name: /IEEE/ }));
    expect(screen.getByText(/Coming soon/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Tracking link/ })).not.toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: /Manuscript title/ }),
      'Graph neural networks for ECG',
    );
    await user.type(
      screen.getByRole('textbox', { name: /^Journal/ }),
      'IEEE Transactions on Tests',
    );
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));

    await screen.findByRole('list', { name: 'Editorial timeline' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'IEEE Transactions on Tests',
    );
    expect(screen.getByRole('link', { name: 'Graph neural networks for ECG' })).toBeInTheDocument();
  });

  it('edits a manuscript', async () => {
    const { manuscript } = await seedSubmission();
    const { user, router } = renderApp(`/manuscripts/${manuscript.id}/edit`);

    const title = await screen.findByLabelText(/^Title/);
    await user.clear(title);
    await user.type(title, 'Renamed manuscript');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    // The edit page header also updates live, so wait for an element unique to the detail page.
    await screen.findByRole('heading', { name: 'Submissions' });
    expect(router.state.location.pathname).toBe(`/manuscripts/${manuscript.id}`);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Renamed manuscript');
    expect((await store.manuscripts.get(manuscript.id))?.revision).toBe(1);
  });

  it('links a resubmission to the same manuscript', async () => {
    const { manuscript } = await seedSubmission();
    const { user } = renderApp(`/manuscripts/${manuscript.id}`);

    await user.click(await screen.findByRole('link', { name: '+ Resubmit' }));
    await user.click(await screen.findByRole('radio', { name: /MDPI/ }));
    expect(screen.getByRole('combobox', { name: /^Manuscript/ })).toHaveDisplayValue(
      'Same manuscript as: Seeded',
    );
    await user.type(screen.getByRole('textbox', { name: /^Journal/ }), 'Second Journal');
    await user.click(screen.getByRole('button', { name: 'Start tracking' }));

    // Lands on the new submission, with the "received" event already on the timeline.
    const timeline = await screen.findByRole('list', { name: 'Editorial timeline' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Second Journal');
    expect(within(timeline).getByText('Submission received')).toBeInTheDocument();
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

    const timeline = await screen.findByRole('list', { name: 'Editorial timeline' });
    expect(within(timeline).getByText('Editor assigned')).toBeInTheDocument();
    expect(within(timeline).getByText('Manual')).toBeInTheDocument();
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

    // Both the timeline and the current status show the raw wording, flagged as not mapped.
    const timeline = await screen.findByRole('list', { name: 'Editorial timeline' });
    expect(within(timeline).getByText('“Awaiting AE Assignment”')).toBeInTheDocument();
    expect(screen.getAllByText('“Awaiting AE Assignment”')).toHaveLength(2);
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
