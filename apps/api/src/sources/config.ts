import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/** Repo root, resolved from this file so the default config path does not depend on cwd. */
export const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
export const DEFAULT_SOURCES_CONFIG = 'config/sources.json';

const base = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lowercase letters, digits and dashes'),
  name: z.string().min(1),
  enabled: z.boolean().default(true),
};

const httpUrl = z.url({ protocol: /^https?$/ });

/**
 * Generic RSS/Atom source: either static `feeds` (filtered locally by keyword) or a search feed
 * `urlTemplate` containing `{query}`.
 */
const RssSourceSchema = z
  .object({
    ...base,
    type: z.literal('rss'),
    feeds: z.array(httpUrl).min(1).optional(),
    urlTemplate: z
      .string()
      .refine((t) => t.includes('{query}'), 'must contain {query}')
      .refine((t) => httpUrl.safeParse(t.replace('{query}', 'x')).success, 'must be an http(s) URL')
      .optional(),
    /** Query param of a redirect link that holds the real publisher URL (Bing: `url`). */
    linkParam: z.string().min(1).optional(),
    /** Query param for 1-based result offsets (Bing: `first=1, 11, 21`). */
    pageParam: z.string().min(1).optional(),
    /** Items per page, used to compute `pageParam` offsets. */
    pageSize: z.number().int().min(1).max(100).default(10),
    maxPages: z.number().int().min(1).max(10).default(1),
  })
  .refine((s) => (s.feeds === undefined) !== (s.urlTemplate === undefined), {
    message: 'an rss source needs exactly one of "feeds" or "urlTemplate"',
  });

const GuardianSourceSchema = z.object({
  ...base,
  type: z.literal('guardian'),
  /** Name of the env var holding the key; the key itself never goes in this file. */
  apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'must be an env var name'),
  pageSize: z.number().int().min(1).max(200).default(50),
  maxPages: z.number().int().min(1).max(10).default(1),
});

const SourceConfigSchema = z.discriminatedUnion('type', [RssSourceSchema, GuardianSourceSchema]);

const SearchSettingsSchema = z.object({
  perSourceTimeoutMs: z.number().int().min(100).max(60_000).default(8_000),
  maxResultsPerSource: z.number().int().min(1).max(500).default(50),
  maxMergedResults: z.number().int().min(1).max(1_000).default(150),
});

export const SourcesConfigSchema = z
  .object({
    search: SearchSettingsSchema.prefault({}),
    sources: z.array(SourceConfigSchema),
  })
  .superRefine((cfg, ctx) => {
    const seen = new Set<string>();
    cfg.sources.forEach((s, i) => {
      if (seen.has(s.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['sources', i, 'id'],
          message: `duplicate id "${s.id}"`,
        });
      }
      seen.add(s.id);
    });
  });

export type RssSourceConfig = z.infer<typeof RssSourceSchema>;
export type GuardianSourceConfig = z.infer<typeof GuardianSourceSchema>;
export type SourceConfig = z.infer<typeof SourceConfigSchema>;
export type SearchSettings = z.infer<typeof SearchSettingsSchema>;
export type SourcesConfig = z.infer<typeof SourcesConfigSchema>;

export interface LoadedSourcesConfig extends SourcesConfig {
  /** Non-fatal problems to log at startup (e.g. a source disabled for a missing API key). */
  warnings: string[];
}

/**
 * Validate a parsed config and disable sources whose API key env var is unset. Throws a readable
 * error on invalid config. Key values are only checked for presence, never logged.
 */
export function parseSourcesConfig(
  raw: unknown,
  env: NodeJS.ProcessEnv = process.env,
  label = 'sources config',
): LoadedSourcesConfig {
  const parsed = SourcesConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid ${label}:\n${z.prettifyError(parsed.error)}`);
  }
  const warnings: string[] = [];
  const sources = parsed.data.sources.map((source) => {
    if (source.type === 'guardian' && source.enabled && !env[source.apiKeyEnv]?.trim()) {
      warnings.push(`Source "${source.id}" disabled: env var ${source.apiKeyEnv} is not set`);
      return { ...source, enabled: false };
    }
    return source;
  });
  return { ...parsed.data, sources, warnings };
}

/** Resolve the config path: `SOURCES_CONFIG` (absolute, or relative to the repo root) or the default. */
export function resolveSourcesConfigPath(configured?: string): string {
  const path = configured?.trim() || DEFAULT_SOURCES_CONFIG;
  return isAbsolute(path) ? path : resolve(REPO_ROOT, path);
}

/** Read and validate `config/sources.json` (or `SOURCES_CONFIG`); fails fast with a readable error. */
export function loadSourcesConfig(
  options: { path?: string; env?: NodeJS.ProcessEnv } = {},
): LoadedSourcesConfig {
  const env = options.env ?? process.env;
  const path = resolveSourcesConfigPath(options.path ?? env.SOURCES_CONFIG);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`Could not read sources config at ${path}: ${(err as Error).message}`, {
      cause: err,
    });
  }
  return parseSourcesConfig(raw, env, `sources config (${path})`);
}
