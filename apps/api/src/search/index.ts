import type { Config } from '../config';
import type { Repositories } from '../repositories/types';
import type { Sources } from '../sources';
import { SourceAggregator } from '../sources/aggregator';
import { LiveSearchService } from './liveSearch';
import { mockStoreFor } from './mockArticleStore';
import { MockSearchService } from './mockSearchService';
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

/** Default simulated latency of a mock live fetch. */
const MOCK_LIVE_FETCH_MS = 400;

/**
 * `MOCK_SOURCES=true`: `MockSearchService` over the fixture sources and the mock article store
 * it shares with `MockIngestService`. `false`: the interim live search across the sources in
 * `config/sources.json` (`LiveSearchService` over `SourceAggregator`). G replaces both with
 * DB-first search over `repositories.articles`.
 */
export function createSearchService({
  config,
  sources,
  onSourceError,
  mockLatencyMs,
}: SearchDeps): SearchService {
  if (config.MOCK_SOURCES) {
    return new MockSearchService(mockStoreFor(sources), sources.registry.sources, {
      minResults: config.SEARCH_MIN_RESULTS,
      maxAgeDays: config.SEARCH_MAX_AGE_DAYS,
      latencyMs: mockLatencyMs ?? MOCK_LIVE_FETCH_MS,
      onSourceError,
    });
  }
  const live = new SourceAggregator(sources.registry, sources.settings, {
    onUnexpectedError: onSourceError,
  });
  return new LiveSearchService(live, { maxAgeDays: config.SEARCH_MAX_AGE_DAYS });
}
