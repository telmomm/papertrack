import { z } from 'zod';

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  /** How often the scheduler looks for checks that are due (cron). */
  SCHEDULE_CRON: z.string().default('*/15 * * * *'),
  /**
   * Vault private keys (PEM, newest first), only for the worker: they open
   * tracking links and portal credentials (ADR 0002).
   */
  VAULT_PRIVATE_KEY_FILE: z.string().min(1).default('/run/secrets/vault_private_key'),
});
export type WorkerConfig = z.infer<typeof ConfigSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): WorkerConfig {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}
