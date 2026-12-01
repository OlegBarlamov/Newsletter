import type { SourceSummary } from '@news-insight/shared';
import type { SourceConfig, SourcesConfig } from './config';
import { createGuardianSource } from './guardian/guardianSource';
import type { FetchFn } from './http';
import { createRssSource } from './rss/rssSource';
import type { NewsSource } from './types';

export interface SourceDeps {
  fetch?: FetchFn;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

type Factory<T extends SourceConfig['type']> = (
  config: Extract<SourceConfig, { type: T }>,
  deps: SourceDeps,
) => NewsSource;

/** Adapter per config `type`. Adding a provider = one adapter + one entry here (+ its zod schema). */
export const SOURCE_FACTORIES: { [T in SourceConfig['type']]: Factory<T> } = {
  rss: createRssSource,
  guardian: createGuardianSource,
};

export interface SourceRegistry {
  /** Instances of the enabled sources. */
  sources: NewsSource[];
  /** Every configured source, for `GET /api/sources`; `enabled` is false when its key is missing. */
  summaries: SourceSummary[];
}

export function createSourceRegistry(
  config: Pick<SourcesConfig, 'sources'>,
  deps: SourceDeps = {},
): SourceRegistry {
  const sources = config.sources
    .filter((s) => s.enabled)
    .map((s) => (SOURCE_FACTORIES[s.type] as Factory<typeof s.type>)(s, deps));
  const summaries = config.sources.map(({ id, name, enabled }) => ({ id, name, enabled }));
  return { sources, summaries };
}
