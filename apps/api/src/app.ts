import { Hono } from 'hono';

export interface AppDependencies {
  version: string;
  /** Whether the database answers. */
  pingDatabase(): Promise<boolean>;
}

/** Error body shared by every endpoint: never internal details. */
export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

/** The HTTP API, mounted at /api/v1. Dependencies are injected for testing. */
export function createApp(deps: AppDependencies) {
  const app = new Hono().basePath('/api/v1');

  app.get('/health', async (c) => {
    const database = (await deps.pingDatabase()) ? 'ok' : 'unavailable';
    return c.json(
      { status: database === 'ok' ? 'ok' : 'degraded', version: deps.version, database },
      database === 'ok' ? 200 : 503,
    );
  });

  app.notFound((c) => c.json(errorBody('not_found', 'Not found.'), 404));

  app.onError((error, c) => {
    console.error(JSON.stringify({ level: 'error', msg: 'unhandled', error: String(error) }));
    return c.json(errorBody('internal', 'Something went wrong.'), 500);
  });

  return app;
}
