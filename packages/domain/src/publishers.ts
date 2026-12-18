/**
 * Publisher catalogue: how an author can follow a submission with each one.
 *
 * Shared by the web app (to guide the user and pre-validate links) and, from
 * Milestone 4, by the Worker (as the allow-list of tracking hosts). Listing a
 * publisher here does not mean PaperTrack can fetch its status automatically:
 * that depends on a verified connector.
 */

export const TRACKING_METHODS = ['tracking_url', 'portal_account', 'manual'] as const;

/**
 * - `tracking_url`: the publisher gives authors a personal link that shows the
 *   status without signing in. PaperTrack can store it (and, once a connector
 *   is verified, read it from the Worker).
 * - `portal_account`: the portal requires signing in. The author connects
 *   their portal account once; the PaperTrack server signs in with it (read
 *   only) and follows every submission in that account.
 * - `manual`: no supported mechanism yet; the user records changes by hand.
 */
export type TrackingMethod = (typeof TRACKING_METHODS)[number];

export interface Publisher {
  id: string;
  name: string;
  trackingMethod: TrackingMethod;
  /** Hosts accepted for tracking links (exact host names). */
  trackingUrlHosts: readonly string[];
  /** Query parameter a tracking link must carry (e.g. Elsevier's `uuid`), and its format. */
  trackingUrlParam?: { name: string; pattern: RegExp };
  /** Short explanation shown to the user. */
  guidance: string;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PUBLISHERS: readonly Publisher[] = [
  {
    id: 'elsevier',
    name: 'Elsevier',
    trackingMethod: 'tracking_url',
    // Links look like https://track.authorhub.elsevier.com/?uuid=<uuid>
    trackingUrlHosts: ['track.authorhub.elsevier.com'],
    trackingUrlParam: { name: 'uuid', pattern: UUID_PATTERN },
    guidance:
      'After you submit, Elsevier emails you a personal “Track your submission” link (track.authorhub.elsevier.com). Paste it here: journal, title and status are read from it.',
  },
  {
    id: 'ieee',
    name: 'IEEE',
    trackingMethod: 'portal_account',
    trackingUrlHosts: [],
    guidance:
      'IEEE journals use ScholarOne, which requires signing in. Connect your ScholarOne account and PaperTrack will follow your submissions (coming soon).',
  },
  {
    id: 'mdpi',
    name: 'MDPI',
    trackingMethod: 'manual',
    trackingUrlHosts: [],
    guidance: 'MDPI submissions are followed in its SuSy portal, which requires signing in.',
  },
  {
    id: 'springer-nature',
    name: 'Springer Nature',
    trackingMethod: 'portal_account',
    trackingUrlHosts: [],
    guidance:
      'Springer Nature journals use SNAPP or Editorial Manager, which require signing in. Connect your Springer Nature account and PaperTrack will follow your submissions (coming soon).',
  },
  {
    id: 'wiley',
    name: 'Wiley',
    trackingMethod: 'manual',
    trackingUrlHosts: [],
    guidance: 'Wiley journals use submission portals that require signing in.',
  },
  {
    id: 'taylor-francis',
    name: 'Taylor & Francis',
    trackingMethod: 'manual',
    trackingUrlHosts: [],
    guidance: 'Taylor & Francis journals use submission portals that require signing in.',
  },
  {
    id: 'other',
    name: 'Other publisher',
    trackingMethod: 'manual',
    trackingUrlHosts: [],
    guidance: 'Follow the submission in the journal’s portal and record changes here.',
  },
];

export function getPublisher(id: string | null | undefined): Publisher | undefined {
  return id ? PUBLISHERS.find((publisher) => publisher.id === id) : undefined;
}

/** The parts of a WHATWG URL used here (typed locally to avoid DOM libs). */
interface ParsedUrl {
  protocol: string;
  hostname: string;
  username: string;
  password: string;
  pathname: string;
  search: string;
  hash: string;
  searchParams: { get(name: string): string | null };
}

/** WHATWG URL, available in browsers, Workers and Node. */
const UrlConstructor = (globalThis as unknown as { URL: new (input: string) => ParsedUrl }).URL;

/** Parse a URL, accepting only `https:`. */
export function parseHttpsUrl(value: string): ParsedUrl | null {
  try {
    const url = new UrlConstructor(value);
    return url.protocol === 'https:' && url.hostname !== '' ? url : null;
  } catch {
    return null;
  }
}

/** Whether `url` is an acceptable tracking link for `publisher`. */
export function isTrackingUrlFor(publisher: Publisher, url: string): boolean {
  const parsed = parseHttpsUrl(url);
  return (
    publisher.trackingMethod === 'tracking_url' &&
    parsed !== null &&
    parsed.username === '' &&
    parsed.password === '' &&
    publisher.trackingUrlHosts.includes(parsed.hostname.toLowerCase()) &&
    (publisher.trackingUrlParam === undefined ||
      publisher.trackingUrlParam.pattern.test(
        parsed.searchParams.get(publisher.trackingUrlParam.name) ?? '',
      ))
  );
}

/** The publisher a tracking link belongs to, if it is recognized. */
export function detectPublisherFromTrackingUrl(url: string): Publisher | undefined {
  return PUBLISHERS.find((publisher) => isTrackingUrlFor(publisher, url));
}

/**
 * The host of a link, for display. Tracking links can work as credentials,
 * so the UI shows only this, never the full URL.
 */
export function linkHost(url: string): string | null {
  return parseHttpsUrl(url)?.hostname ?? null;
}

/*
 * On the PaperTrack server tracking links are sealed (only the worker can
 * read them). The api shows a link redacted to the address of its site,
 * `https://<host>/`; storing a submission with its redacted link back keeps
 * the sealed one. A real tracking link always carries more than its host.
 */

/** The link reduced to its site, e.g. `https://track.authorhub.elsevier.com/`. */
export function redactTrackingUrl(url: string): string | null {
  const parsed = parseHttpsUrl(url);
  return parsed ? `https://${parsed.hostname.toLowerCase()}/` : null;
}

/** Whether `url` is a redacted tracking link (see {@link redactTrackingUrl}). */
export function isRedactedTrackingUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const parsed = parseHttpsUrl(url);
  return (
    parsed !== null &&
    (parsed.pathname === '/' || parsed.pathname === '') &&
    parsed.search === '' &&
    parsed.hash === '' &&
    parsed.username === '' &&
    parsed.password === ''
  );
}
