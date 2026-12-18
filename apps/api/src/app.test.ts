import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

describe('health', () => {
  it('reports ok when the database answers', async () => {
    const app = createApp({ version: '1.2.3', pingDatabase: async () => true });
    const response = await app.request('/api/v1/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', version: '1.2.3', database: 'ok' });
  });

  it('reports degraded (503) when it does not', async () => {
    const app = createApp({ version: 'dev', pingDatabase: async () => false });
    const response = await app.request('/api/v1/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: 'degraded', database: 'unavailable' });
  });

  it('answers unknown routes with the common error body', async () => {
    const app = createApp({ version: 'dev', pingDatabase: async () => true });
    const response = await app.request('/api/v1/nope');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
  });
});

describe('configuration', () => {
  it('requires a database and applies defaults', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(loadConfig({ DATABASE_URL: 'postgres://x' })).toMatchObject({
      PORT: 3000,
      NODE_ENV: 'development',
    });
  });
});
