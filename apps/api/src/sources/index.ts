import type { Config } from '../config';
import { MOCK_SOURCES } from '../services/mock/mockArticles';
import { loadSourcesConfig, type SearchSettings, SourcesConfigSchema } from './config';
import { createSourceRegistry, type SourceDeps, type SourceRegistry } from './registry';

export interface Sources {
  registry: SourceRegistry;
  /** Timeouts and caps for live searches across sources. */
  settings: SearchSettings;
  /** Non-fatal problems to log at startup (e.g. a source disabled for a missing API key). */
  warnings: string[];
}

/**
 * `MOCK_SOURCES=true`: the offline fixture sources. Until M-API adds `sources/fixture`, that is
 * the fixture source list only (search runs on `MockSearchService`). `false`: the sources in
 * `config/sources.json` (or `SOURCES_CONFIG`).
 */
export function createSources(
  config: Pick<Config, 'MOCK_SOURCES' | 'SOURCES_CONFIG'>,
  deps: SourceDeps = {},
): Sources {
  if (config.MOCK_SOURCES) {
    return {
      registry: { sources: [], summaries: MOCK_SOURCES },
      settings: SourcesConfigSchema.parse({ sources: [] }).search,
      warnings: [],
    };
  }
  const loaded = loadSourcesConfig({ path: config.SOURCES_CONFIG, env: deps.env });
  return {
    registry: createSourceRegistry(loaded, deps),
    settings: loaded.search,
    warnings: loaded.warnings,
  };
}
