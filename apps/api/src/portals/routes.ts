import type { PortalAccount, PortalAccountsStore } from '@papertrack/db';
import {
  getPortal,
  maskUsername,
  NewPortalAccountSchema,
  normalizePortalSiteUrl,
  PortalAccountPatchSchema,
  type PortalAccountView,
  type PortalCredentials,
} from '@papertrack/domain';
import type { Sealer } from '@papertrack/vault';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { z } from 'zod';
import type { AuthEnv } from '../auth/routes.ts';
import type { PortalTestQueue } from '../queues.ts';

export interface PortalOptions {
  accounts: PortalAccountsStore;
  /** Public key only: the api can seal credentials but never read them. */
  sealer: Sealer;
  queue: PortalTestQueue;
  now?: () => Date;
  newId?: () => string;
  /** Whether the worker can sign in to a portal (default: the catalogue). */
  signInAvailable?: (portalId: string) => boolean;
}

/** Accounts per user, at most. */
const MAX_ACCOUNTS = 20;
/** "Test sign-in" at most this often per account (portals lock accounts that try too often). */
const TEST_MIN_INTERVAL_MS = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Status = 400 | 401 | 404 | 409 | 429;
const fail = (
  c: Context,
  status: Status,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) => c.json({ error: { code, message, ...extra } }, status);

function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path.at(-1) ?? 'body');
    errors[field] ??= issue.message;
  }
  return errors;
}

const sealCredentials = (sealer: Sealer, userId: string, id: string, c: PortalCredentials) =>
  sealer.seal(JSON.stringify({ username: c.username, password: c.password }), {
    purpose: 'portal-credentials',
    userId,
    recordId: id,
  });

const catalogueSignIn = (portalId: string) => getPortal(portalId)?.signInAvailable ?? false;

function view(account: PortalAccount, canSignIn: (portalId: string) => boolean): PortalAccountView {
  return {
    id: account.id,
    portalId: account.portalId,
    siteUrl: account.siteUrl,
    label: account.label,
    usernameHint: account.usernameHint,
    status: account.status,
    attentionReason: account.attentionReason,
    statusMessage: account.statusMessage,
    lastVerifiedAt: account.lastVerifiedAt,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    canTest: canSignIn(account.portalId),
  };
}

/**
 * Portal accounts (ADR 0002). Credentials are write-only: they are sealed on
 * arrival with the vault's public key and never returned, logged or readable
 * by the api.
 */
export function createPortalRoutes(options: PortalOptions) {
  const { accounts, sealer, queue } = options;
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? (() => crypto.randomUUID());
  const canSignIn = options.signInAvailable ?? catalogueSignIn;
  const show = (account: PortalAccount) => view(account, canSignIn);
  const routes = new Hono<AuthEnv>();

  routes.use('*', async (c, next) => {
    if (!c.get('session')) return fail(c, 401, 'unauthorized', 'Sign in first.');
    return next();
  });
  routes.use(
    '*',
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => c.json({ error: { code: 'too_large', message: 'Too large.' } }, 413),
    }),
  );

  const userOf = (c: Context<AuthEnv>) => {
    const session = c.get('session');
    if (!session) throw new Error('portal route reached without a session');
    return session.user.id;
  };

  async function json(c: Context<AuthEnv>): Promise<unknown> {
    try {
      return await c.req.json();
    } catch {
      return undefined;
    }
  }

  async function ownAccount(c: Context<AuthEnv>) {
    const id = c.req.param('id') ?? '';
    return UUID.test(id) ? accounts.get(userOf(c), id) : null;
  }

  async function startTest(userId: string, account: PortalAccount) {
    if (!canSignIn(account.portalId)) return false;
    await accounts.markTestRequested(userId, account.id, now());
    return queue.enqueue({ userId, accountId: account.id });
  }

  routes.get('/', async (c) => c.json((await accounts.list(userOf(c))).map(show)));

  routes.post('/', async (c) => {
    const userId = userOf(c);
    const parsed = NewPortalAccountSchema.safeParse(await json(c));
    if (!parsed.success) {
      return fail(c, 400, 'invalid_input', 'Check the highlighted fields.', {
        fieldErrors: fieldErrors(parsed.error),
      });
    }
    const input = parsed.data;
    const portal = getPortal(input.portalId);
    if (!portal) return fail(c, 400, 'invalid_input', 'Unknown portal.');
    let siteUrl: string | null = null;
    if (portal.site) {
      siteUrl = normalizePortalSiteUrl(portal, input.siteUrl ?? '');
      if (!siteUrl) {
        return fail(c, 400, 'invalid_input', 'Check the highlighted fields.', {
          fieldErrors: { siteUrl: `Enter the address of the site, like ${portal.site.example}.` },
        });
      }
    }
    if ((await accounts.list(userId)).length >= MAX_ACCOUNTS) {
      return fail(c, 409, 'conflict', `At most ${MAX_ACCOUNTS} portal accounts.`);
    }
    const id = newId();
    const account = await accounts.create(userId, {
      id,
      portalId: portal.id,
      siteUrl,
      label: input.label,
      usernameHint: maskUsername(input.username),
      credentialsSealed: sealCredentials(sealer, userId, id, input),
    });
    await startTest(userId, account);
    return c.json(show((await accounts.get(userId, id)) ?? account), 201);
  });

  routes.patch('/:id', async (c) => {
    const userId = userOf(c);
    const account = await ownAccount(c);
    if (!account) return fail(c, 404, 'not_found', 'Not found.');
    const parsed = PortalAccountPatchSchema.safeParse(await json(c));
    if (!parsed.success) {
      return fail(c, 400, 'invalid_input', 'Check the highlighted fields.', {
        fieldErrors: fieldErrors(parsed.error),
      });
    }
    const { label, credentials } = parsed.data;
    if (label !== undefined) await accounts.setLabel(userId, account.id, label);
    if (credentials) {
      const updated = await accounts.replaceCredentials(userId, account.id, {
        usernameHint: maskUsername(credentials.username),
        credentialsSealed: sealCredentials(sealer, userId, account.id, credentials),
      });
      if (updated) await startTest(userId, updated);
    }
    const latest = await accounts.get(userId, account.id);
    return latest ? c.json(show(latest)) : fail(c, 404, 'not_found', 'Not found.');
  });

  routes.delete('/:id', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id) || !(await accounts.delete(userOf(c), id))) {
      return fail(c, 404, 'not_found', 'Not found.');
    }
    return c.body(null, 204);
  });

  routes.post('/:id/test', async (c) => {
    const userId = userOf(c);
    const account = await ownAccount(c);
    if (!account) return fail(c, 404, 'not_found', 'Not found.');
    if (!canSignIn(account.portalId)) {
      return fail(c, 409, 'conflict', 'PaperTrack cannot sign in to this portal yet.');
    }
    const last = account.testRequestedAt ? Date.parse(account.testRequestedAt) : null;
    if (last !== null && now().getTime() - last < TEST_MIN_INTERVAL_MS) {
      return fail(c, 429, 'too_soon', 'Tested a moment ago. Try again in a minute.', {
        retryAt: new Date(last + TEST_MIN_INTERVAL_MS).toISOString(),
      });
    }
    return c.json({ queued: await startTest(userId, account) }, 202);
  });

  return routes;
}
