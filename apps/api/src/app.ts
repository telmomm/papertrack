import { Hono } from 'hono';
import { createAuth, sameOriginWrites, type AuthEnv, type AuthOptions } from './auth/routes.ts';
import { createDataRoutes, type StoreFactory, type TrackingOptions } from './data/routes.ts';
import { createPortalRoutes, type PortalOptions } from './portals/routes.ts';

export interface AppDependencies {
  version: string;
  /** Whether the database answers. */
  pingDatabase(): Promise<boolean>;
  auth: AuthOptions;
  /** The data store of a signed-in user. */
  storeFor: StoreFactory;
  tracking: TrackingOptions;
  portals: PortalOptions;
}

/** Error body shared by every endpoint: never internal details. */
export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

/** The HTTP API, mounted at /api/v1. Dependencies are injected for testing. */
export function createApp(deps: AppDependencies) {
  const app = new Hono<AuthEnv>().basePath('/api/v1');
  const auth = createAuth(deps.auth);

  app.use('*', async (c, next) => {
    await next();
    // API answers are per user: never cache them.
    c.header('Cache-Control', 'no-store');
  });

  app.get('/health', async (c) => {
    const database = (await deps.pingDatabase()) ? 'ok' : 'unavailable';
    return c.json(
      { status: database === 'ok' ? 'ok' : 'degraded', version: deps.version, database },
      database === 'ok' ? 200 : 503,
    );
  });

  app.use('*', sameOriginWrites(deps.auth.publicUrl));
  app.use('*', auth.session);
  app.route('/', auth.routes);
  app.route('/data', createDataRoutes(deps.storeFor, deps.tracking));
  app.route('/portal-accounts', createPortalRoutes(deps.portals));

  app.notFound((c) => c.json(errorBody('not_found', 'Not found.'), 404));

  app.onError((error, c) => {
    console.error(JSON.stringify({ level: 'error', msg: 'unhandled', error: String(error) }));
    return c.json(errorBody('internal', 'Something went wrong.'), 500);
  });

  return app;
}
