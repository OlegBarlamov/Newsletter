/**
 * Server configuration, read from env once at startup. The defaults are full mock mode: no keys,
 * no network, and the local Docker database (`npm run db:up`). Empty values (`OPENAI_API_KEY=`
 * copied from `.env.example`) count as unset.
 */
export interface Config {
  PORT: number;
  HOST: string;
  /**
   * A Postgres URL. Default = the Docker database (`docker-compose.yml`); `memory://` = PGlite in
   * memory (tests only); production gets the Render Postgres URL.
   */
  DATABASE_URL: string;

  /** `mock` = deterministic lexicon analysis; `openai` needs `OPENAI_API_KEY` and `OPENAI_MODEL`. */
  LLM_PROVIDER: 'mock' | 'openai';
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  /**
   * 0–2; lower = more repeatable output. Unset = not sent (reasoning models such as the o-series
   * reject a custom temperature).
   */
  OPENAI_TEMPERATURE?: number;
  /** `mock` derives the content status from the URL; `readability` fetches the page. */
  EXTRACTOR: 'mock' | 'readability';

  /** The one news provider: `mock` (offline fixtures) or `gnews` (needs `GNEWS_API_KEY`). */
  NEWS_SOURCE: 'mock' | 'gnews';
  GNEWS_API_KEY?: string;
  /** Minutes Top stories pages (`latest`) are cached in memory; 0 turns the cache off. */
  HEADLINES_CACHE_TTL_MIN: number;
  /**
   * Signs search results so `POST /api/analyses` accepts only articles this server returned.
   * Required in production (`NODE_ENV=production`); locally a fixed development value is used.
   */
  ARTICLE_SIGNING_SECRET: string;

  /** Article text sent to the LLM is capped at this many characters (`inputTruncated`). */
  LLM_MAX_INPUT_CHARS: number;
  /** Extracted text shorter than this is treated as partial / paywalled. */
  MIN_FULLTEXT_CHARS: number;
  /** Simulated latency of the mock news source and the mock LLM (tests set 0). */
  MOCK_LATENCY_MS: number;
}

/** Used when `ARTICLE_SIGNING_SECRET` is unset outside production; never in production. */
const DEV_SIGNING_SECRET = 'development-only-article-signing-secret';

/**
 * Build the config from `env` and fail fast on bad values. Error messages name the variable but
 * never echo its value, so secrets don't end up in logs. `loadConfig({})` is full mock mode.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const str = (key: string) => env[key]?.trim() || undefined;

  const int = (key: string, fallback: number) => {
    const raw = str(key);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(`${key} must be a non-negative integer`);
    }
    return value;
  };

  const temperature = () => {
    const raw = str('OPENAI_TEMPERATURE');
    if (raw === undefined) return undefined;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 2) {
      throw new Error('OPENAI_TEMPERATURE must be a number from 0 to 2');
    }
    return value;
  };

  const oneOf = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const raw = str(key) ?? fallback;
    if (!allowed.includes(raw as T))
      throw new Error(`${key} must be one of: ${allowed.join(', ')}`);
    return raw as T;
  };

  const config: Config = {
    PORT: int('PORT', 3001),
    HOST: str('HOST') ?? 'localhost',
    DATABASE_URL: str('DATABASE_URL') ?? 'postgres://news:news@localhost:5433/news_insight',
    LLM_PROVIDER: oneOf('LLM_PROVIDER', ['mock', 'openai'], 'mock'),
    OPENAI_API_KEY: str('OPENAI_API_KEY'),
    OPENAI_MODEL: str('OPENAI_MODEL'),
    OPENAI_TEMPERATURE: temperature(),
    EXTRACTOR: oneOf('EXTRACTOR', ['mock', 'readability'], 'mock'),
    NEWS_SOURCE: oneOf('NEWS_SOURCE', ['mock', 'gnews'], 'mock'),
    GNEWS_API_KEY: str('GNEWS_API_KEY'),
    HEADLINES_CACHE_TTL_MIN: int('HEADLINES_CACHE_TTL_MIN', 180),
    ARTICLE_SIGNING_SECRET: str('ARTICLE_SIGNING_SECRET') ?? DEV_SIGNING_SECRET,
    LLM_MAX_INPUT_CHARS: int('LLM_MAX_INPUT_CHARS', 24_000),
    MIN_FULLTEXT_CHARS: int('MIN_FULLTEXT_CHARS', 1_200),
    MOCK_LATENCY_MS: int('MOCK_LATENCY_MS', 500),
  };

  const url = config.DATABASE_URL;
  if (url !== 'memory://' && !url.startsWith('postgres://') && !url.startsWith('postgresql://')) {
    throw new Error('DATABASE_URL must be a postgres:// URL or memory://');
  }
  if (config.LLM_PROVIDER === 'openai' && !(config.OPENAI_API_KEY && config.OPENAI_MODEL)) {
    throw new Error('OPENAI_API_KEY and OPENAI_MODEL are required when LLM_PROVIDER=openai');
  }
  if (env.NODE_ENV === 'production' && config.ARTICLE_SIGNING_SECRET === DEV_SIGNING_SECRET) {
    throw new Error('ARTICLE_SIGNING_SECRET is required in production');
  }
  if (config.ARTICLE_SIGNING_SECRET.length < 32) {
    throw new Error('ARTICLE_SIGNING_SECRET must be at least 32 characters');
  }
  if (config.NEWS_SOURCE === 'gnews' && !config.GNEWS_API_KEY) {
    throw new Error('GNEWS_API_KEY is required when NEWS_SOURCE=gnews');
  }
  return config;
}
