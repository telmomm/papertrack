import { z } from 'zod';

const flag = z
  .enum(['true', 'false', '1', '0', ''])
  .default('false')
  .transform((value) => value === 'true' || value === '1');

/** Server configuration, read once from the environment and validated. */
const ConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    /** Public origin of the app, e.g. https://papertrack.example. */
    PUBLIC_URL: z.url().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1),
    /** Version reported by /health (set at image build time). */
    APP_VERSION: z.string().default('dev'),
    /** ORCID public API client. Without it, sign-in is disabled. */
    ORCID_CLIENT_ID: z.string().trim().optional(),
    ORCID_CLIENT_SECRET: z.string().trim().optional(),
    /** https://orcid.org, or https://sandbox.orcid.org for testing. */
    ORCID_BASE_URL: z.url().default('https://orcid.org'),
    /**
     * Vault public key (PEM). The api seals tracking links and portal
     * credentials with it; it cannot open them (ADR 0002).
     */
    VAULT_PUBLIC_KEY_FILE: z.string().min(1).default('/run/secrets/vault_public_key'),
    SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    /** Development only: sign in as any ORCID iD without ORCID. */
    AUTH_DEV_LOGIN: flag,
  })
  .refine((config) => !(config.AUTH_DEV_LOGIN && config.NODE_ENV === 'production'), {
    path: ['AUTH_DEV_LOGIN'],
    message: 'AUTH_DEV_LOGIN cannot be used in production',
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
