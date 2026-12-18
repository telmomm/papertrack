import { ConnectorError, type ConnectorContext, type FetchLike } from '@papertrack/connector-core';
import { describe, expect, it, vi } from 'vitest';
import {
  ELSEVIER_TRACKER_API,
  elsevierTrackingId,
  elsevierTrackUrlConnector as connector,
} from './elsevier-track-url.ts';
import fixture from './fixtures/under-review.json' with { type: 'json' };

const UUID = '00000000-0000-4000-8000-000000000000';
const LINK = `https://track.authorhub.elsevier.com/?uuid=${UUID}`;
const NOW = new Date('2026-12-18T12:00:00.000Z');

function contextReturning(status: number, body: unknown): ConnectorContext & { fetch: FetchLike } {
  return {
    now: () => NOW,
    fetch: vi.fn<FetchLike>(async () => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (body instanceof Error) throw body;
        return body;
      },
    })),
  };
}

describe('Elsevier tracking links', () => {
  it('extracts the tracking id of valid links only', () => {
    expect(elsevierTrackingId(LINK)).toBe(UUID);
    expect(
      elsevierTrackingId(`https://track.authorhub.elsevier.com/?uuid=${UUID.toUpperCase()}`),
    ).toBe(UUID);
    expect(elsevierTrackingId('https://track.authorhub.elsevier.com/?uuid=../../admin')).toBeNull();
    expect(elsevierTrackingId(`https://evil.example/?uuid=${UUID}`)).toBeNull();
    expect(connector.canHandle({ trackingUrl: LINK })).toBe(true);
  });
});

describe('Elsevier connector', () => {
  it('reads status, details and reviewer activity from the tracker API', async () => {
    const ctx = contextReturning(200, fixture);
    const result = await connector.fetchSnapshot({ trackingUrl: LINK }, ctx);

    expect(ctx.fetch).toHaveBeenCalledWith(`${ELSEVIER_TRACKER_API}${UUID}`, expect.anything());
    expect(result).toMatchObject({
      connectorId: 'elsevier-track-url',
      sourceType: 'official_tracking_url',
      observedAt: NOW.toISOString(),
      rawStatus: 'Under Review',
      normalizedStatus: 'under_review',
      confidence: 'confirmed',
      details: {
        journalName: 'Journal of Example Studies',
        manuscriptTitle: 'An example manuscript about fictitious results',
        submissionReference: 'JEXAMPLE-D-26-00001',
        submittedAt: '2026-09-21T14:13:20.000Z',
      },
      evidence: {
        status: '3/r0',
        statusCode: '3',
        statusLabel: 'Under Review',
        revision: '0',
        reviewInvitationsSent: '2+',
        reviewInvitationsAccepted: '1',
        reviewsCompleted: '0',
        lastReviewActivity: '2026-10-03T04:00:00.000Z',
      },
    });
    expect(result.events).toEqual([
      expect.objectContaining({ eventType: 'submission_received', sourceEventId: 'submitted' }),
    ]);
  });

  it('never keeps author names', async () => {
    const result = await connector.fetchSnapshot(
      { trackingUrl: LINK },
      contextReturning(200, fixture),
    );
    expect(JSON.stringify(result)).not.toContain('Ada Example');
  });

  it('keeps an unknown status code with Elsevier’s wording, without inventing a meaning', async () => {
    const result = await connector.fetchSnapshot(
      { trackingUrl: LINK },
      contextReturning(200, { ...fixture, Status: 99 }),
    );
    expect(result).toMatchObject({
      rawStatus: 'Review Complete',
      normalizedStatus: null,
      confidence: 'unknown',
      evidence: { statusCode: '99' },
    });
  });

  it('maps known codes and revisions', async () => {
    const result = await connector.fetchSnapshot(
      { trackingUrl: LINK },
      contextReturning(200, { ...fixture, Status: 4, LatestRevisionNumber: 1 }),
    );
    expect(result.normalizedStatus).toBe('review_round_completed');
    expect(result.evidence.status).toBe('4/r1');
    expect(result.events.map((e) => [e.eventType, e.rawStatus])).toEqual([
      ['submission_received', null],
      ['revision_submitted', '1st revision'],
    ]);
  });

  it.each([
    [404, fixture, 'not_found'],
    [429, fixture, 'rate_limited'],
    [500, fixture, 'network_error'],
    [200, { unexpected: true }, 'unexpected_response'],
    [200, new SyntaxError('not json'), 'unexpected_response'],
  ])('reports HTTP %i / bad bodies as typed errors', async (status, body, code) => {
    await expect(
      connector.fetchSnapshot({ trackingUrl: LINK }, contextReturning(status, body)),
    ).rejects.toMatchObject({ constructor: ConnectorError, code });
  });

  it('reports network failures without exposing the link', async () => {
    const ctx: ConnectorContext = {
      now: () => NOW,
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    };
    const error = await connector
      .fetchSnapshot({ trackingUrl: LINK }, ctx)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'network_error' });
    expect(String((error as Error).message)).not.toContain(UUID);
  });

  it('refuses other links without any network request', async () => {
    const ctx = contextReturning(200, fixture);
    await expect(
      connector.fetchSnapshot({ trackingUrl: 'https://example.com/?uuid=x' }, ctx),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    expect(ctx.fetch).not.toHaveBeenCalled();
  });
});
