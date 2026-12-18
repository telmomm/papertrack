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

  it('accepts https tracking links on the publisher host and its subdomains', () => {
    expect(isTrackingUrlFor(elsevier, 'https://track.example.elsevier.com/?uuid=abc')).toBe(true);
    expect(detectPublisherFromTrackingUrl('https://elsevier.com/track')?.id).toBe('elsevier');
  });

  it('rejects other hosts, look-alike hosts, plain http and embedded credentials', () => {
    expect(isTrackingUrlFor(elsevier, 'https://example.org/track')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://elsevier.com.attacker.example/track')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://notelsevier.com/track')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'http://track.elsevier.com/')).toBe(false);
    expect(isTrackingUrlFor(elsevier, 'https://user:pass@track.elsevier.com/')).toBe(false);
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
