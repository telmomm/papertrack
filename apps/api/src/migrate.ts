import { runMigrations } from '@papertrack/db';

/** One-off: apply database migrations, then exit (the `migrate` container). */
const url = process.env.DATABASE_URL;
const folder = process.env.MIGRATIONS_DIR ?? new URL('../migrations', import.meta.url).pathname;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
await runMigrations(url, folder);
console.log(JSON.stringify({ level: 'info', msg: 'migrations applied' }));
