import { z } from 'zod';
import { parseHttpsUrl } from './publishers.ts';

/**
 * Submission portals that require signing in. The author connects their
 * portal account once; the PaperTrack worker signs in with it (read only).
 * Credentials are sealed: only the worker can read them (ADR 0002).
 */
export interface Portal {
  id: string;
  name: string;
  /** Publishers whose journals use this portal. */
  publisherIds: readonly string[];
  /**
   * Portals where every journal has its own site (and account) need the
   * site's address; `hosts` lists the accepted host names or `*.` suffixes.
   */
  site: { hosts: readonly string[]; example: string } | null;
  /**
   * Whether the worker can already sign in to this portal. Until then,
   * accounts can be connected but not tested or read.
   */
  signInAvailable: boolean;
  guidance: string;
}

export const PORTALS: readonly Portal[] = [
  {
    id: 'scholarone',
    name: 'ScholarOne Manuscripts',
    publisherIds: ['ieee'],
    site: {
      hosts: ['*.manuscriptcentral.com'],
      example: 'https://mc.manuscriptcentral.com/your-journal',
    },
    signInAvailable: false,
    guidance:
      'Used by IEEE and many other journals. Each journal has its own ScholarOne site and account: give the address where you sign in.',
  },
  {
    id: 'springer-nature',
    name: 'Springer Nature (SNAPP)',
    publisherIds: ['springer-nature'],
    site: null,
    signInAvailable: false,
    guidance: 'The account you use to submit to Springer Nature journals.',
  },
];

export function getPortal(id: string | null | undefined): Portal | undefined {
  return id ? PORTALS.find((portal) => portal.id === id) : undefined;
}

function hostAllowed(hosts: readonly string[], host: string): boolean {
  return hosts.some((allowed) =>
    allowed.startsWith('*.') ? host.endsWith(allowed.slice(1)) : host === allowed,
  );
}

/**
 * The portal site's address, normalized (`https://host/path`, no query), or
 * `null` if it is not a site of this portal.
 */
export function normalizePortalSiteUrl(portal: Portal, url: string): string | null {
  if (!portal.site) return null;
  const parsed = parseHttpsUrl(url.trim());
  if (!parsed || parsed.username !== '' || parsed.password !== '') return null;
  const host = parsed.hostname.toLowerCase();
  if (!hostAllowed(portal.site.hosts, host)) return null;
  const path = parsed.pathname.replace(/\/+$/, '');
  return `https://${host}${path}`;
}

/** Shown instead of the username, e.g. `a•••@uni.example`. */
export function maskUsername(username: string): string {
  const value = username.trim();
  const at = value.lastIndexOf('@');
  if (at > 0) return `${value.slice(0, 1)}•••${value.slice(at)}`;
  return `${value.slice(0, Math.min(2, Math.max(0, value.length - 2)))}•••`;
}

export const PORTAL_ACCOUNT_STATUSES = [
  /** Not tested yet (or credentials just changed). */
  'pending',
  /** Signed in successfully on the last attempt. */
  'connected',
  /** The user must act: see `attentionReason`. */
  'needs_attention',
] as const;
export type PortalAccountStatus = (typeof PORTAL_ACCOUNT_STATUSES)[number];

export const ATTENTION_REASONS = [
  'wrong_password',
  'two_factor',
  'captcha',
  'locked',
  'site_not_found',
] as const;
export type AttentionReason = (typeof ATTENTION_REASONS)[number];

/** What the user should do, per reason. */
export const ATTENTION_MESSAGES: Record<AttentionReason, string> = {
  wrong_password: 'The portal did not accept the username or password. Update them.',
  two_factor:
    'The portal asks for a verification code (two-step sign-in), which PaperTrack cannot enter.',
  captcha:
    'The portal asked to prove this is not a robot. Sign in once yourself in the portal, then test again.',
  locked: 'The portal says the account is locked. Unlock it in the portal, then test again.',
  site_not_found:
    'This address is not a site of the portal. Check it and connect the account again.',
};

const Credential = (max: number) =>
  z.string().min(1, 'This field is required.').max(max, `At most ${max} characters.`);

export const PortalCredentialsSchema = z.object({
  username: Credential(320).trim().min(1, 'This field is required.'),
  password: Credential(1024),
});
export type PortalCredentials = z.infer<typeof PortalCredentialsSchema>;

const Label = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .transform((value) => (value === '' ? null : value));

/** What the user gives to connect a portal account. */
export const NewPortalAccountSchema = PortalCredentialsSchema.extend({
  portalId: z.string().refine((id) => getPortal(id) !== undefined, 'Unknown portal.'),
  siteUrl: z.string().max(500).nullable().default(null),
  label: Label.default(null),
});
export type NewPortalAccount = z.input<typeof NewPortalAccountSchema>;

/** What the user can change; credentials are replaced as a pair. */
export const PortalAccountPatchSchema = z
  .object({
    label: Label.optional(),
    credentials: PortalCredentialsSchema.optional(),
  })
  .strict();
export type PortalAccountPatch = z.input<typeof PortalAccountPatchSchema>;

/** A portal account as the api shows it: never its credentials. */
export interface PortalAccountView {
  id: string;
  portalId: string;
  siteUrl: string | null;
  label: string | null;
  usernameHint: string;
  status: PortalAccountStatus;
  attentionReason: AttentionReason | null;
  /** Last problem in plain words (also for temporary failures). */
  statusMessage: string | null;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Whether "Test sign-in" can be used now. */
  canTest: boolean;
}
