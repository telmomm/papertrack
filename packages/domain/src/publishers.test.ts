import { describe, expect, it } from 'vitest';
import {
  detectPublisherFromTrackingUrl,
  getPublisher,
  isTrackingUrlFor,
  linkHost,
  PUBLISHERS,
} from './publishers.ts';

const elsevier = getPublisher('elsevier')!;

describe('publisher catalogue', () => {
  it('has unique ids and only lists tracking hosts for tracking-link publishers', () => {
    expect(new Set(PUBLISHERS.map((p) => p.id)).size).toBe(PUBLISHERS.length);
    for (const publisher of PUBLISHERS) {
      expect(publisher.trackingUrlHosts.length > 0).toBe(
        publisher.trackingMethod === 'tracking_url',
      );
    }
  });

  const sampleLink =
    'https://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000000';

  it('accepts https tracking links on the exact tracking host, with their parameter', () => {
    expect(isTrackingUrlFor(elsevier, sampleLink)).toBe(true);
    expect(detectPublisherFromTrackingUrl(sampleLink)?.id).toBe('elsevier');
  });

  it('rejects links without the tracking parameter or on other Elsevier hosts', () => {
    expect(isTrackingUrlFor(elsevier, 'https://track.authorhub.elsevier.com/')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://track.authorhub.elsevier.com/?uuid=')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://www.elsevier.com/?uuid=abc')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://track.authorhub.elsevier.com/?uuid=../../x')).toBe(
      false,
    );
  });

  it('rejects other hosts, look-alike hosts, plain http and embedded credentials', () => {
    expect(isTrackingUrlFor(elsevier, 'https://example.org/track')).toBe(false);
    expect(
      isTrackingUrlFor(
        elsevier,
        'https://track.authorhub.elsevier.com.attacker.example/?uuid=00000000-0000-4000-8000-000000000000',
      ),
    ).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://notelsevier.com/track')).toBe(false);
    expect(
      isTrackingUrlFor(
        elsevier,
        'http://track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000000',
      ),
    ).toBe(false);
    expect(
      isTrackingUrlFor(
        elsevier,
        'https://user:pass@track.authorhub.elsevier.com/?uuid=00000000-0000-4000-8000-000000000000',
      ),
    ).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'not a url')).toBe(false);
  });

  it('never offers tracking links for sign-in portals', () => {
    expect(isTrackingUrlFor(getPublisher('ieee')!, 'https://mc.manuscriptcentral.com/x')).toBe(
      false,
    );
  });

  it('shows only the host of a link', () => {
    expect(linkHost('https://track.elsevier.com/?uuid=secret-token')).toBe('track.elsevier.com');
    expect(linkHost('javascript:alert(1)')).toBeNull();
  });
});
