import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDatabase, pingDatabase, runMigrations } from './client.ts';
import {
  createTestDatabase,
  migrationsFolder,
  testServerUrl,
  type TestDatabase,
} from './testing.ts';

describe.skipIf(!testServerUrl)('database migrations', () => {
  let database: TestDatabase;
  let url: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    url = database.url;
  });

  afterAll(async () => {
    await database.drop();
  });

  it('apply cleanly and are idempotent', async () => {
    await runMigrations(url, migrationsFolder);
    await runMigrations(url, migrationsFolder);
    const handle = connectDatabase(url);
    try {
      expect(await pingDatabase(handle.pool)).toBe(true);
      const { rows } = await handle.pool.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema = 'public' order by 1",
      );
      expect(rows.map((r) => r.table_name)).toEqual(
        expect.arrayContaining([
          'editorial_events',
          'manuscripts',
          'sessions',
          'submissions',
          'tracking_snapshots',
          'users',
        ]),
      );
    } finally {
      await handle.close();
    }
  });

  it('refuse to link rows of different users', async () => {
    const handle = connectDatabase(url);
    try {
      const { rows } = await handle.pool.query<{ id: string }>(
        "insert into users (orcid) values ('0000-0000-0000-0001'), ('0000-0000-0000-0002') returning id",
      );
      const [alice, bob] = rows.map((r) => r.id);
      const now = new Date().toISOString();
      await handle.pool.query(
        'insert into manuscripts (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)',
        ['m-alice', alice, now],
      );
      await expect(
        handle.pool.query(
          'insert into submissions (id, user_id, manuscript_id, created_at, updated_at) values ($1, $2, $3, $4, $4)',
          ['s-bob', bob, 'm-alice', now],
        ),
      ).rejects.toThrow(/foreign key/);
    } finally {
      await handle.close();
    }
  });
});

describe('pingDatabase', () => {
  it('reports an unreachable database as down', async () => {
    const pool = new pg.Pool({ connectionString: 'postgres://nobody@127.0.0.1:1/none', max: 1 });
    expect(await pingDatabase(pool)).toBe(false);
    await pool.end();
  });
});
