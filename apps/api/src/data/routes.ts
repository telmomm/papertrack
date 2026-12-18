import {
  DomainError,
  DomainValidationError,
  type EditorialEvent,
  EntityNotFoundError,
  type Manuscript,
  type ObservationRecord,
  type PaperTrackData,
  type PaperTrackStore,
  type Submission,
  type TrackedSubmission,
  getPublisher,
  isRedactedTrackingUrl,
  linkHost,
  type TrackingSnapshot,
} from '@papertrack/domain';
import { canCheckNow, findConnector, type TrackingConnector } from '@papertrack/connector-core';
import type { SubmissionCheck } from '@papertrack/db';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AuthEnv } from '../auth/routes.ts';
import type { CheckQueue } from '../queues.ts';

/** Opens the store of one user. */
export type StoreFactory = (userId: string) => PaperTrackStore;

/** Automatic checks done by the worker. */
export interface TrackingOptions {
  connectors: readonly TrackingConnector[];
  getCheck(userId: string, submissionId: string): Promise<SubmissionCheck | null>;
  queue: CheckQueue;
  now?: () => Date;
}

const MB = 1024 * 1024;

/** Thrown for request problems detected before reaching the store. */
class BadRequest extends Error {}

/**
 * The user's data, mirroring {@link PaperTrackStore}: the web app's remote
 * store calls these routes one to one. The store validates every entity.
 */
export function createDataRoutes(storeFor: StoreFactory, tracking: TrackingOptions) {
  const now = tracking.now ?? (() => new Date());
  const routes = new Hono<AuthEnv>();

  routes.use('*', async (c, next) => {
    if (!c.get('session')) {
      return c.json({ error: { code: 'unauthorized', message: 'Sign in first.' } }, 401);
    }
    return next();
  });

  // Imports can be large; everything else is small.
  routes.put('/', bodyLimit({ maxSize: 20 * MB, onError: (c) => tooLarge(c) }));
  routes.use('*', bodyLimit({ maxSize: 1 * MB, onError: (c) => tooLarge(c) }));

  const userOf = (c: Context<AuthEnv>) => {
    const session = c.get('session');
    if (!session) throw new Error('data route reached without a session');
    return session.user.id;
  };
  const store = (c: Context<AuthEnv>) => storeFor(userOf(c));

  async function body<T>(c: Context<AuthEnv>): Promise<T> {
    try {
      return (await c.req.json()) as T;
    } catch {
      throw new BadRequest('The request body must be JSON.');
    }
  }

  /** The id in the path must match the one in the body. */
  function sameId(c: Context<AuthEnv>, entity: { id?: unknown }) {
    if (entity.id !== c.req.param('id')) throw new BadRequest('The id does not match the path.');
  }

  const found = <T>(c: Context<AuthEnv>, value: T | undefined) =>
    value === undefined
      ? c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404)
      : c.json(value as object);

  // Manuscripts
  routes.get('/manuscripts', async (c) => c.json(await store(c).manuscripts.list()));
  routes.get('/manuscripts/:id', async (c) =>
    found(c, await store(c).manuscripts.get(c.req.param('id'))),
  );
  routes.put('/manuscripts/:id', async (c) => {
    const manuscript = await body<Manuscript>(c);
    sameId(c, manuscript);
    await store(c).manuscripts.put(manuscript);
    return c.body(null, 204);
  });
  routes.delete('/manuscripts/:id', async (c) => {
    await store(c).manuscripts.delete(c.req.param('id'));
    return c.body(null, 204);
  });

  // Submissions
  routes.get('/submissions', async (c) => {
    const manuscriptId = c.req.query('manuscriptId');
    const submissions = store(c).submissions;
    return c.json(
      manuscriptId ? await submissions.listByManuscript(manuscriptId) : await submissions.list(),
    );
  });
  routes.get('/submissions/:id', async (c) =>
    found(c, await store(c).submissions.get(c.req.param('id'))),
  );
  routes.put('/submissions/:id', async (c) => {
    const submission = await body<Submission>(c);
    sameId(c, submission);
    await store(c).submissions.put(submission);
    return c.body(null, 204);
  });
  // Automatic checks (by the worker)

  /**
   * Whether the worker can check this submission. The api sees tracking links
   * redacted (they are sealed), so it goes by publisher and host; the link was
   * validated when it was stored.
   */
  function canCheck(submission: Submission): boolean {
    const url = submission.trackingUrl;
    if (url === null) return false;
    if (!isRedactedTrackingUrl(url)) return findConnector(submission, tracking.connectors) !== null;
    const host = linkHost(url);
    const publisher = getPublisher(submission.publisherId);
    return (
      host !== null &&
      publisher !== undefined &&
      publisher.trackingUrlHosts.includes(host) &&
      tracking.connectors.some((connector) => connector.publisherId === publisher.id)
    );
  }

  async function trackedSubmission(c: Context<AuthEnv>) {
    const userId = userOf(c);
    const submission = await store(c).submissions.get(c.req.param('id') ?? '');
    if (!submission) return null;
    const supported = canCheck(submission);
    const check = await tracking.getCheck(userId, submission.id);
    return { userId, submission, supported, check };
  }

  routes.get('/submissions/:id/check', async (c) => {
    const found = await trackedSubmission(c);
    if (!found) return c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404);
    const { supported, check } = found;
    return c.json({
      supported,
      lastCheckedAt: check?.lastCheckedAt ?? null,
      lastSuccessAt: check?.lastSuccessAt ?? null,
      nextCheckAt: supported ? (check?.nextCheckAt ?? null) : null,
      error: check?.lastErrorCode
        ? { code: check.lastErrorCode, message: check.lastErrorMessage }
        : null,
    });
  });

  routes.post('/submissions/:id/check', async (c) => {
    const found = await trackedSubmission(c);
    if (!found) return c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404);
    if (!found.supported) {
      return c.json(
        {
          error: { code: 'conflict', message: 'This submission cannot be checked automatically.' },
        },
        409,
      );
    }
    const allowed = canCheckNow(found.check?.lastCheckedAt ?? null, now());
    if (!allowed.allowed) {
      return c.json(
        {
          error: {
            code: 'too_soon',
            message: 'Checked a moment ago. Try again in a few minutes.',
            retryAt: allowed.retryAt.toISOString(),
          },
        },
        429,
      );
    }
    const queued = await tracking.queue.enqueue({
      userId: found.userId,
      submissionId: found.submission.id,
    });
    return c.json({ queued }, 202);
  });

  routes.delete('/submissions/:id', async (c) => {
    await store(c).submissions.delete(c.req.param('id'));
    return c.body(null, 204);
  });
  routes.post('/tracked', async (c) => {
    const tracked = await body<TrackedSubmission>(c);
    if (typeof tracked !== 'object' || tracked === null) throw new BadRequest('Bad body.');
    await store(c).submissions.putTracked(tracked);
    return c.body(null, 204);
  });

  // Editorial events
  routes.get('/events', async (c) => {
    const submissionId = c.req.query('submissionId');
    const events = store(c).events;
    return c.json(submissionId ? await events.listBySubmission(submissionId) : await events.list());
  });
  routes.post('/events', async (c) =>
    c.json(await store(c).events.append(await body<EditorialEvent>(c))),
  );
  routes.delete('/events/:id', async (c) => {
    await store(c).events.deleteManual(c.req.param('id'));
    return c.body(null, 204);
  });

  // Tracking snapshots
  routes.get('/snapshots', async (c) => {
    const submissionId = c.req.query('submissionId');
    const snapshots = store(c).snapshots;
    return c.json(
      submissionId ? await snapshots.listBySubmission(submissionId) : await snapshots.list(),
    );
  });
  routes.post('/snapshots', async (c) => {
    await store(c).snapshots.append(await body<TrackingSnapshot>(c));
    return c.body(null, 204);
  });
  routes.post('/observations', async (c) => {
    const observation = await body<ObservationRecord>(c);
    if (
      typeof observation !== 'object' ||
      observation === null ||
      !Array.isArray(observation.events)
    ) {
      throw new BadRequest('Bad body.');
    }
    return c.json(await store(c).recordObservation(observation));
  });

  // Everything at once
  routes.get('/export', async (c) => {
    c.header('Content-Disposition', 'attachment; filename="papertrack-export.json"');
    return c.json(await store(c).exportData());
  });
  routes.put('/', async (c) => c.json(await store(c).importData(await body<PaperTrackData>(c))));
  routes.delete('/', async (c) => {
    await store(c).clear();
    return c.body(null, 204);
  });

  routes.onError((error, c) => {
    if (error instanceof BadRequest) {
      return c.json({ error: { code: 'invalid_input', message: error.message } }, 400);
    }
    if (error instanceof DomainValidationError) {
      return c.json(
        {
          error: {
            code: 'invalid_input',
            message: error.message,
            issues: error.issues,
            fieldErrors: error.fieldErrors,
          },
        },
        400,
      );
    }
    if (error instanceof EntityNotFoundError) {
      return c.json(
        {
          error: { code: 'not_found', message: error.message, entity: error.entity, id: error.id },
        },
        404,
      );
    }
    if (error instanceof DomainError) {
      return c.json({ error: { code: 'conflict', message: error.message } }, 409);
    }
    if (isUniqueViolation(error)) {
      return c.json({ error: { code: 'conflict', message: 'That record already exists.' } }, 409);
    }
    throw error;
  });

  return routes;
}

function tooLarge(c: Context) {
  return c.json({ error: { code: 'too_large', message: 'The request is too large.' } }, 413);
}

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: unknown } }).cause;
  return (error as { code?: unknown }).code === '23505' || cause?.code === '23505';
}
