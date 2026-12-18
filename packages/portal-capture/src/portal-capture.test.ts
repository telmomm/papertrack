import { describe, expect, it, vi } from 'vitest';
import {
  bookmarkletSource,
  CAPTURE_MESSAGE_TYPE,
  captureFromMessage,
  captureFromPaste,
  MAX_CAPTURE_TEXT,
  READY_MESSAGE,
} from './capture.ts';
import { type PortalReader, PortalFormatError, readCapture } from './reader.ts';
import { capturedToResult, normalizeReference } from './to-result.ts';

const APP = 'https://papertrack.example';
const NOW = new Date('2026-12-18T12:00:00.000Z');

/** Run the bookmarklet against a fake portal page and return what it did. */
function runBookmarklet(pageText: string) {
  const code = decodeURIComponent(
    bookmarkletSource(`${APP}/some/page?x=1`).slice('javascript:'.length),
  );
  const listeners: ((event: { source: unknown; origin: string; data: unknown }) => void)[] = [];
  const popup = { postMessage: vi.fn() };
  const env = {
    document: { body: { innerText: pageText }, title: 'Author dashboard' },
    location: { pathname: '/journal-x/author' },
    window: { open: vi.fn(() => popup) },
    alert: vi.fn(),
    addEventListener: (_type: string, listener: (typeof listeners)[number]) =>
      listeners.push(listener),
    removeEventListener: vi.fn(),
    setTimeout: vi.fn(),
  };
  new Function(...Object.keys(env), code)(...Object.values(env));
  const dispatch = (event: { source: unknown; origin: string; data: unknown }) =>
    listeners.forEach((listener) => listener(event));
  return { env, popup, dispatch };
}

describe('bookmarklet', () => {
  it('reads nothing but visible text, loads no code and makes no request', () => {
    const code = decodeURIComponent(bookmarkletSource(APP));
    for (const forbidden of [
      'cookie',
      'localStorage',
      'sessionStorage',
      'fetch',
      'XMLHttpRequest',
      'import(',
      'createElement',
      'value',
    ]) {
      expect(code).not.toContain(forbidden);
    }
  });

  it('opens PaperTrack and sends the text only to PaperTrack, once it is ready', () => {
    const { env, popup, dispatch } = runBookmarklet('Manuscript JEX-1 Under Review');
    expect(env.window.open).toHaveBeenCalledWith(`${APP}/import`, 'papertrack-import');

    dispatch({ source: popup, origin: 'https://evil.example', data: READY_MESSAGE });
    dispatch({ source: {}, origin: APP, data: READY_MESSAGE });
    expect(popup.postMessage).not.toHaveBeenCalled();

    dispatch({ source: popup, origin: APP, data: READY_MESSAGE });
    expect(popup.postMessage).toHaveBeenCalledWith(
      {
        type: CAPTURE_MESSAGE_TYPE,
        path: '/journal-x/author',
        title: 'Author dashboard',
        text: 'Manuscript JEX-1 Under Review',
      },
      APP,
    );
  });

  it('does nothing on an empty page', () => {
    const { env } = runBookmarklet('   ');
    expect(env.window.open).not.toHaveBeenCalled();
    expect(env.alert).toHaveBeenCalled();
  });
});

describe('captures', () => {
  it('accepts bookmarklet messages, taking the origin from the event', () => {
    const capture = captureFromMessage(
      {
        type: CAPTURE_MESSAGE_TYPE,
        path: '/a',
        title: 't',
        text: 'hello',
        origin: 'https://spoofed',
      },
      'https://portal.example',
      NOW,
    );
    expect(capture).toEqual({
      origin: 'https://portal.example',
      path: '/a',
      title: 't',
      text: 'hello',
      capturedAt: NOW.toISOString(),
      via: 'bookmarklet',
    });
  });

  it('ignores anything else', () => {
    expect(captureFromMessage('hello', APP)).toBeNull();
    expect(captureFromMessage({ type: CAPTURE_MESSAGE_TYPE, text: '' }, APP)).toBeNull();
    expect(
      captureFromMessage(
        {
          type: CAPTURE_MESSAGE_TYPE,
          path: null,
          title: null,
          text: 'x'.repeat(MAX_CAPTURE_TEXT + 1),
        },
        APP,
      ),
    ).toBeNull();
  });

  it('truncates very long pasted pages', () => {
    expect(captureFromPaste('x'.repeat(MAX_CAPTURE_TEXT + 10), NOW).text).toHaveLength(
      MAX_CAPTURE_TEXT,
    );
  });
});

const testReader: PortalReader = {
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
        const [reference = null, rawStatus = null] = line.split('|');
        return {
          reference,
          title: null,
          journalName: 'Test Journal',
          rawStatus,
          normalizedStatus: rawStatus === 'Under Review' ? 'under_review' : null,
          statusDate: null,
          submittedAt: '2026-10-01',
        };
      }),
};

describe('reading captures', () => {
  it('uses the reader that recognizes the page', () => {
    const reading = readCapture(captureFromPaste('TEST PORTAL\nTJ-1|Under Review\n', NOW), [
      testReader,
    ]);
    expect(reading.reader.id).toBe('test-portal');
    expect(reading.submissions.map((s) => s.reference)).toEqual(['TJ-1']);
  });

  it('reports unknown pages and empty lists instead of guessing', () => {
    expect(() => readCapture(captureFromPaste('something else', NOW), [testReader])).toThrow(
      PortalFormatError,
    );
    expect(() => readCapture(captureFromPaste('TEST PORTAL\n', NOW), [testReader])).toThrow(
      /No submissions/,
    );
  });

  it('turns a captured submission into an observation from the portal', () => {
    const [item] = readCapture(captureFromPaste('TEST PORTAL\nTJ-1|Awaiting AE\n', NOW), [
      testReader,
    ]).submissions;
    const result = capturedToResult(testReader, item!, NOW.toISOString());
    expect(result).toMatchObject({
      connectorId: 'test-portal',
      sourceType: 'official_portal_capture',
      rawStatus: 'Awaiting AE',
      normalizedStatus: null,
      confidence: 'unknown',
      details: { submissionReference: 'TJ-1', journalName: 'Test Journal' },
      evidence: { status: 'Awaiting AE' },
    });
    expect(result.events.map((e) => e.eventType)).toEqual(['submission_received']);
  });

  it('compares manuscript numbers ignoring case and spaces', () => {
    expect(normalizeReference(' tj-1 ')).toBe('TJ-1');
    expect(normalizeReference('  ')).toBeNull();
  });
});
