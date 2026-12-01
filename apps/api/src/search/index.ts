import type { Config } from '../config';
import type { Repositories } from '../repositories/types';
import { MockSearchService } from '../services/mock/mockSearchService';
import type { Sources } from '../sources';
import { SourceAggregator } from '../sources/aggregator';
import { LiveSearchService } from './liveSearch';
import type { SearchService } from './types';

export type { SearchRequest, SearchService } from './types';

export interface SearchDeps {
  config: Config;
  repositories: Repositories;
  sources: Sources;
  /** Unexpected (non-`SourceError`) source failures, for logging. */
  onSourceError?: (sourceId: string, err: unknown) => void;
  mockLatencyMs?: number;
}

/**
 * Baseline behaviour behind the new contract: fixture search (`MOCK_SOURCES=true`) or the live
 * sources from `config/sources.json`, with stateless cursors. M-API replaces the mock branch
 * with `MockSearchService`; G replaces both with DB-first search over `repositories.articles`.
 */
export function createSearchService({ config, sources, onSourceError }: SearchDeps): SearchService {
  const live = config.MOCK_SOURCES
    ? new MockSearchService()
    : new SourceAggregator(sources.registry, sources.settings, {
        onUnexpectedError: onSourceError,
      });
  return new LiveSearchService(live, { maxAgeDays: config.SEARCH_MAX_AGE_DAYS });
}
