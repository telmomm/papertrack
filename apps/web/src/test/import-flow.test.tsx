import { createManuscript, createSubmission } from '@papertrack/domain';
import { CAPTURE_MESSAGE_TYPE, type PortalReader, READY_MESSAGE } from '@papertrack/portal-capture';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../data/store.ts';
import { renderApp } from './render-app.tsx';

/** A fictitious portal: first line "TEST PORTAL", then "reference|title|status" lines. */
const testReader: PortalReader = vi.hoisted(() => ({
  id: 'test-portal',
  portalName: 'Test Portal',
  publisherId: 'ieee',
  recognizes: (capture) => capture.text.startsWith('TEST PORTAL'),
  read: (capture) =>
    capture.text
      .split('\n')
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [reference = null, title = null, rawStatus = null] = line.split('|');
        return {
          reference,
          title,
          journalName: 'IEEE Transactions on Tests',
          rawStatus,
          normalizedStatus: rawStatus === 'Under Review' ? 'under_review' : null,
          statusDate: null,
          submittedAt: '2026-10-01',
        };
      }),
}));

vi.mock('@papertrack/portal-capture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@papertrack/portal-capture')>()),
  PORTAL_READERS: [testReader],
}));

beforeEach(async () => {
  await store.clear();
});

afterEach(() => {
  Object.defineProperty(window, 'opener', { value: null, configurable: true, writable: true });
});

describe('importing from a portal', () => {
  it('explains when a pasted page is not recognized', async () => {
    const { user } = renderApp('/import');
    await user.type(await screen.findByLabelText(/Page content/), 'just some text');
    await user.click(screen.getByRole('button', { name: 'Read page' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/does not recognize this page/);
    expect(await store.submissions.list()).toEqual([]);
  });

  it('previews pasted submissions and saves only after confirmation', async () => {
    const manuscript = createManuscript({ title: 'Known manuscript' });
    await store.manuscripts.put(manuscript);
    const known = createSubmission(manuscript.id, {
      publisherId: 'ieee',
      journalName: 'IEEE Transactions on Tests',
      submissionReference: 'TT-0001',
    });
    await store.submissions.put(known);

    const { user, router } = renderApp('/import');
    const textarea = await screen.findByLabelText(/Page content/);
    await user.click(textarea);
    await user.paste(
      'TEST PORTAL\ntt-0001|Known manuscript|Under Review\nTT-0002|A new one|Awaiting AE Recommendation\n',
    );
    await user.click(screen.getByRole('button', { name: 'Read page' }));

    const heading = await screen.findByRole('heading', {
      name: /2 submissions found in Test Portal/,
    });
    const preview = heading.closest('div')!;
    expect(within(preview).getByText(/Update IEEE Transactions on Tests/)).toBeInTheDocument();
    expect(within(preview).getByText('New')).toBeInTheDocument();
    expect(await store.snapshots.list()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Save 2 submissions' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));

    const submissions = await store.submissions.list();
    expect(submissions).toHaveLength(2);
    const created = submissions.find((s) => s.id !== known.id)!;
    expect(created).toMatchObject({
      publisherId: 'ieee',
      submissionReference: 'TT-0002',
      journalName: 'IEEE Transactions on Tests',
    });
    expect((await store.manuscripts.get(created.manuscriptId))?.title).toBe('A new one');

    const knownEvents = await store.events.listBySubmission(known.id);
    expect(knownEvents.map((e) => [e.eventType, e.sourceType])).toEqual([
      ['submission_received', 'official_portal_capture'],
      ['under_review', 'official_portal_capture'],
    ]);
    const createdEvents = await store.events.listBySubmission(created.id);
    // An unmapped status is kept as the portal words it.
    expect(createdEvents.at(-1)).toMatchObject({
      eventType: null,
      rawStatus: 'Awaiting AE Recommendation',
    });
  });

  it('receives a capture from the bookmarklet in the opener tab', async () => {
    const portal = document.createElement('iframe');
    document.body.append(portal);
    const opener = portal.contentWindow!;
    const postMessage = vi.spyOn(opener, 'postMessage').mockImplementation(() => undefined);
    Object.defineProperty(window, 'opener', { value: opener, configurable: true, writable: true });

    renderApp('/import');
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(READY_MESSAGE, '*'));

    const send = (source: Window | null) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            source,
            origin: 'https://portal.example',
            data: {
              type: CAPTURE_MESSAGE_TYPE,
              path: '/author',
              title: 'Author Center',
              text: 'TEST PORTAL\nTT-0003|Sent by bookmark|Under Review\n',
            },
          }),
        );
      });

    // Messages from any other window are ignored.
    send(window);
    send(opener);
    expect(await screen.findByText('Sent by bookmark')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /1 submission found/ })).toBeInTheDocument();
    portal.remove();
  });
});
