import { z } from 'zod';

/** Default recency window for search: older articles are dropped from every source. */
export const DEFAULT_SEARCH_MAX_AGE_DAYS = 30;

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  HOST: z.string().default('localhost'),
  SEARCH_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(365).default(DEFAULT_SEARCH_MAX_AGE_DAYS),
  /** `true` swaps the real news sources for offline fixtures (`MockSearchService`). */
  MOCK_SOURCES: z.preprocess((v) => (v === '' ? undefined : v), z.stringbool().default(false)),
  /** Path to the sources config; absolute or relative to the repo root (default `config/sources.json`). */
  SOURCES_CONFIG: z.string().trim().optional(),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
