import { z } from 'zod';

/** Server configuration, read once from the environment and validated. */
const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Public origin of the app, e.g. https://papertrack.example. */
  PUBLIC_URL: z.url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  /** Version reported by /health (set at image build time). */
  APP_VERSION: z.string().default('dev'),
});
export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}
