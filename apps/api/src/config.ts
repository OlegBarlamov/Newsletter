import { z } from 'zod';

/** Default recency window for search: older articles are dropped from every source. */
export const DEFAULT_SEARCH_MAX_AGE_DAYS = 30;

/** Empty values (`OPENAI_API_KEY=` copied from `.env.example`) mean "not set". */
const unsetIfEmpty = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = <S extends z.ZodType>(schema: S) => z.preprocess(unsetIfEmpty, schema);

const flag = (fallback: boolean) => optional(z.stringbool().default(fallback));
const int = (min: number, max: number, fallback: number) =>
  optional(z.coerce.number().int().min(min).max(max).default(fallback));
const secret = () => optional(z.string().trim().min(1).optional());

/**
 * Server configuration from env (SPEC §6). The defaults are full mock mode: no keys, no
 * database setup, no network. Production sets `LLM_PROVIDER=openai`, `EXTRACTOR=readability`
 * and `MOCK_SOURCES=false`.
 */
const EnvSchema = z
  .object({
    PORT: int(1, 65_535, 3001),
    HOST: optional(z.string().default('localhost')),

    /** Postgres connection string (Neon in production). Unset = embedded PGlite at `./data/pglite`. */
    DATABASE_URL: secret(),

    /** `mock` = deterministic lexicon analysis; `openai` needs `OPENAI_API_KEY` and `OPENAI_MODEL`. */
    LLM_PROVIDER: optional(z.enum(['mock', 'openai']).default('mock')),
    OPENAI_API_KEY: secret(),
    OPENAI_MODEL: optional(z.string().trim().min(1).optional()),
    /** `mock` derives the content status from the URL; `readability` fetches the page. */
    EXTRACTOR: optional(z.enum(['mock', 'readability']).default('mock')),

    /** `true` = offline fixture sources; `false` = the sources in `config/sources.json`. */
    MOCK_SOURCES: flag(true),
    /** Path to the sources config; absolute or relative to the repo root (default `config/sources.json`). */
    SOURCES_CONFIG: optional(z.string().trim().optional()),
    GNEWS_API_KEY: secret(),

    /** Bearer token Vercel Cron sends to `GET /api/cron/refresh`. Unset = the cron route always 401s. */
    CRON_SECRET: secret(),
    /** A source is not fetched again by a refresh within this many minutes (unless forced). */
    REFRESH_COOLDOWN_MIN: int(0, 24 * 60, 15),
    /** On page 1, fewer stored matches than this triggers a live fetch from the sources. */
    SEARCH_MIN_RESULTS: int(0, 100, 10),
    SEARCH_MAX_AGE_DAYS: int(1, 365, DEFAULT_SEARCH_MAX_AGE_DAYS),
    /** Article text sent to the LLM is capped at this many characters (`inputTruncated`). */
    LLM_MAX_INPUT_CHARS: int(1_000, 500_000, 24_000),
    /** Extracted text shorter than this is treated as partial / paywalled. */
    MIN_FULLTEXT_CHARS: int(0, 100_000, 1_200),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER !== 'openai') return;
    for (const key of ['OPENAI_API_KEY', 'OPENAI_MODEL'] as const) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when LLM_PROVIDER=openai`,
        });
      }
    }
  });

export type Config = z.infer<typeof EnvSchema>;

/**
 * Parse and validate the environment. Throws with every problem listed (values are not echoed,
 * so secrets never end up in logs). `loadConfig({})` is the full mock-mode configuration.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
