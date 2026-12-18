import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { fakePortals, fakeTracking, memoryAuthStore, PUBLIC_URL, testApp } from './test/fakes.ts';

function appWithDatabase(up: boolean) {
  return createApp({
    version: '1.2.3',
    pingDatabase: async () => up,
    storeFor: () => {
      throw new Error('unused');
    },
    tracking: fakeTracking().tracking,
    portals: fakePortals().portals,
    auth: { store: memoryAuthStore().store, orcid: null, publicUrl: PUBLIC_URL, sessionDays: 30 },
  });
}

describe('health', () => {
  it('reports ok when the database answers', async () => {
    const response = await appWithDatabase(true).request('/api/v1/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', version: '1.2.3', database: 'ok' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('reports degraded (503) when it does not', async () => {
    const response = await appWithDatabase(false).request('/api/v1/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: 'degraded', database: 'unavailable' });
  });

  it('answers unknown routes with the common error body', async () => {
    const response = await testApp().app.request('/api/v1/nope');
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
      ORCID_BASE_URL: 'https://orcid.org',
      SESSION_DAYS: 30,
      AUTH_DEV_LOGIN: false,
    });
  });

  it('refuses development sign-in in production', () => {
    expect(() =>
      loadConfig({ DATABASE_URL: 'postgres://x', NODE_ENV: 'production', AUTH_DEV_LOGIN: 'true' }),
    ).toThrow(/AUTH_DEV_LOGIN/);
  });
});
