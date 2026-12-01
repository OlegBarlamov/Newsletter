import type { Config } from '../config';
import { loadSourcesConfig, type SearchSettings, SourcesConfigSchema } from './config';
import { createFixtureSources } from './fixture';
import { createSourceRegistry, type SourceDeps, type SourceRegistry } from './registry';

export interface Sources {
  registry: SourceRegistry;
  /** Timeouts and caps for live searches across sources. */
  settings: SearchSettings;
  /** Non-fatal problems to log at startup (e.g. a source disabled for a missing API key). */
  warnings: string[];
}

/**
 * `MOCK_SOURCES=true`: the offline fixture sources (`sources/fixture`). `false`: the sources in
 * `config/sources.json` (or `SOURCES_CONFIG`).
 */
export function createSources(
  config: Pick<Config, 'MOCK_SOURCES' | 'SOURCES_CONFIG'>,
  deps: SourceDeps = {},
): Sources {
  if (config.MOCK_SOURCES) {
    const sources = createFixtureSources({ now: deps.now });
    return {
      registry: {
        sources,
        summaries: sources.map(({ id, name }) => ({ id, name, enabled: true })),
      },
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
