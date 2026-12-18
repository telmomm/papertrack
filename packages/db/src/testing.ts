import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSealer, createVault, generateVaultKeys } from '@papertrack/vault';
import pg from 'pg';
import { runMigrations } from './client.ts';

/**
 * Helpers for integration tests against a real PostgreSQL. They need
 * TEST_DATABASE_URL: a server where a throwaway database can be created
 * (CI provides one; locally: `docker compose -f deploy/compose.dev.yaml up -d`).
 */
export const testServerUrl = process.env.TEST_DATABASE_URL;

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

export interface TestDatabase {
  url: string;
  drop(): Promise<void>;
}

/** Create an empty throwaway database (optionally migrated). */
export async function createTestDatabase(
  options: { migrate?: boolean } = {},
): Promise<TestDatabase> {
  if (!testServerUrl) throw new Error('TEST_DATABASE_URL is not set');
  const serverUrl = testServerUrl;
  const name = `papertrack_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const parsed = new URL(serverUrl);
  parsed.pathname = `/${name}`;
  const url = parsed.toString();
  if (options.migrate) await runMigrations(url, migrationsFolder);
  return {
    url,
    async drop() {
      const client = new pg.Client({ connectionString: serverUrl });
      await client.connect();
      await client.query(`drop database if exists ${name} with (force)`);
      await client.end();
    },
  };
}

/** A vault for tests: `testVault` opens (worker), `testSealer` only seals (api). */
const testKeys = generateVaultKeys();
export const testVault = createVault(testKeys.privateKeyPem);
export const testSealer = createSealer(testKeys.publicKeyPem);
