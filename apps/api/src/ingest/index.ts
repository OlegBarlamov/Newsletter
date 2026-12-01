import { ArticleRefSchema } from '@news-insight/shared';
import type { Config } from '../config';
import { normalizeUrl } from '../lib/url';
import { toNewArticle } from '../repositories/mappers';
import type { Repositories } from '../repositories/types';
import { mockStoreFor } from '../search/mockArticleStore';
import type { Sources } from '../sources';
import { type ArticleSink, MockIngestService } from './mockIngestService';
import type { IngestService } from './types';

export type { IngestService } from './types';

export interface IngestDeps {
  config: Config;
  repositories: Repositories;
  sources: Sources;
  mockLatencyMs?: number;
}

/** Default simulated latency of a mock source fetch. */
const MOCK_FETCH_MS = 600;

/**
 * `MOCK_SOURCES=true`: `MockIngestService` over the fixture sources, storing into the mock
 * article store that `MockSearchService` reads (so a Refresh adds the "breaking" fixtures).
 * `false`: the same service over the real sources, storing into `repositories.articles` (nothing
 * reads those rows until G's DB-first search, which replaces this service).
 */
export function createIngestService({
  config,
  repositories,
  sources,
  mockLatencyMs,
}: IngestDeps): IngestService {
  const sink: ArticleSink = config.MOCK_SOURCES
    ? (articles, fetchedAt) => mockStoreFor(sources).insertMany(articles, fetchedAt)
    : (articles, fetchedAt) =>
        repositories.articles.insertManyIgnoreExisting(
          articles
            .filter((a) => ArticleRefSchema.safeParse(a).success)
            .map((a) =>
              toNewArticle(a, {
                urlNormalized: normalizeUrl(a.url),
                contentText: null,
                contentStatus: null,
                fetchedAt: fetchedAt.toISOString(),
              }),
            ),
        );

  return new MockIngestService(
    sources.registry.sources,
    sources.registry.summaries,
    repositories.sourceStatus,
    sink,
    {
      cooldownMin: config.REFRESH_COOLDOWN_MIN,
      latencyMs: config.MOCK_SOURCES ? (mockLatencyMs ?? MOCK_FETCH_MS) : 0,
      timeoutMs: sources.settings.perSourceTimeoutMs,
      limit: sources.settings.maxResultsPerSource,
      maxAgeDays: config.SEARCH_MAX_AGE_DAYS,
    },
  );
}
