import { z } from 'zod';

/** Empty values (`OPENAI_API_KEY=` copied from `.env.example`) mean "not set". */
const unsetIfEmpty = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = <S extends z.ZodType>(schema: S) => z.preprocess(unsetIfEmpty, schema);

const int = (min: number, max: number, fallback: number) =>
  optional(z.coerce.number().int().min(min).max(max).default(fallback));
const secret = () => optional(z.string().trim().min(1).optional());

/** Server configuration from env. The defaults are full mock mode: no keys, no network. */
const EnvSchema = z
  .object({
    PORT: int(1, 65_535, 3001),
    HOST: optional(z.string().default('localhost')),
    /** Postgres connection string. Unused until the Drizzle repositories land (in-memory for now). */
    DATABASE_URL: secret(),

    /** `mock` = deterministic lexicon analysis; `openai` needs `OPENAI_API_KEY` and `OPENAI_MODEL`. */
    LLM_PROVIDER: optional(z.enum(['mock', 'openai']).default('mock')),
    OPENAI_API_KEY: secret(),
    OPENAI_MODEL: optional(z.string().trim().min(1).optional()),
    /** `mock` derives the content status from the URL; `readability` fetches the page. */
    EXTRACTOR: optional(z.enum(['mock', 'readability']).default('mock')),

    /** The one news provider: `mock` (offline fixtures) or `gnews` (needs `GNEWS_API_KEY`). */
    NEWS_SOURCE: optional(z.enum(['mock', 'gnews']).default('mock')),
    GNEWS_API_KEY: secret(),

    /** Article text sent to the LLM is capped at this many characters (`inputTruncated`). */
    LLM_MAX_INPUT_CHARS: int(1_000, 500_000, 24_000),
    /** Extracted text shorter than this is treated as partial / paywalled. */
    MIN_FULLTEXT_CHARS: int(0, 100_000, 1_200),
    /** Simulated latency of the mock news source and the mock LLM (tests set 0). */
    MOCK_LATENCY_MS: int(0, 60_000, 500),
  })
  .superRefine((env, ctx) => {
    const require = (key: keyof typeof env, when: string) => {
      if (env[key]) return;
      ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required when ${when}` });
    };
    if (env.LLM_PROVIDER === 'openai') {
      require('OPENAI_API_KEY', 'LLM_PROVIDER=openai');
      require('OPENAI_MODEL', 'LLM_PROVIDER=openai');
    }
    if (env.NEWS_SOURCE === 'gnews') require('GNEWS_API_KEY', 'NEWS_SOURCE=gnews');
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
