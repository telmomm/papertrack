import { describe, expect, it } from 'vitest';
import {
  getPortal,
  maskUsername,
  NewPortalAccountSchema,
  normalizePortalSiteUrl,
  PortalAccountPatchSchema,
} from './portals.ts';
import { isRedactedTrackingUrl, redactTrackingUrl } from './publishers.ts';

const UUID = '00000000-0000-4000-8000-000000000000';

describe('redacted tracking links', () => {
  it('reduces a link to its site', () => {
    expect(redactTrackingUrl(`https://Track.Authorhub.Elsevier.com/?uuid=${UUID}`)).toBe(
      'https://track.authorhub.elsevier.com/',
    );
    expect(redactTrackingUrl('not a link')).toBeNull();
  });

  it('tells redacted links from real ones', () => {
    expect(isRedactedTrackingUrl('https://track.authorhub.elsevier.com/')).toBe(true);
    expect(isRedactedTrackingUrl(`https://track.authorhub.elsevier.com/?uuid=${UUID}`)).toBe(false);
    expect(isRedactedTrackingUrl('https://portal.example/track')).toBe(false);
    expect(isRedactedTrackingUrl('https://portal.example/#x')).toBe(false);
    expect(isRedactedTrackingUrl(null)).toBe(false);
  });
});

describe('portals', () => {
  const scholarOne = getPortal('scholarone');
  if (!scholarOne) throw new Error('missing portal');

  it('accepts only the portal’s own sites, normalized', () => {
    expect(
      normalizePortalSiteUrl(scholarOne, ' https://MC.manuscriptcentral.com/journal-x/?a=1 '),
    ).toBe('https://mc.manuscriptcentral.com/journal-x');
    expect(normalizePortalSiteUrl(scholarOne, 'http://mc.manuscriptcentral.com/x')).toBeNull();
    expect(normalizePortalSiteUrl(scholarOne, 'https://manuscriptcentral.com.evil.example/')).toBe(
      null,
    );
    expect(normalizePortalSiteUrl(scholarOne, 'https://u:p@mc.manuscriptcentral.com/x')).toBe(null);
  });

  it('masks usernames', () => {
    expect(maskUsername('ada@uni.example')).toBe('a•••@uni.example');
    expect(maskUsername('ada_lovelace')).toBe('ad•••');
    expect(maskUsername('ab')).toBe('•••');
  });

  it('validates new accounts and patches', () => {
    expect(
      NewPortalAccountSchema.parse({
        portalId: 'springer-nature',
        username: ' ada@uni.example ',
        password: ' secret with spaces ',
      }),
    ).toEqual({
      portalId: 'springer-nature',
      username: 'ada@uni.example',
      password: ' secret with spaces ',
      siteUrl: null,
      label: null,
    });
    expect(
      NewPortalAccountSchema.safeParse({ portalId: 'nope', username: 'a', password: 'b' }),
    ).toMatchObject({ success: false });
    expect(PortalAccountPatchSchema.safeParse({ password: 'x' })).toMatchObject({
      success: false,
    });
  });
});
