import type { ArticleRef, SearchQuery, SearchWarning, SourceSummary } from '@news-insight/shared';

export interface SearchOutcome {
  results: ArticleRef[];
  warnings: SearchWarning[];
}

/** What a search is about; paging is handled on top of it (see `searchPagination.ts`). */
export interface SearchCriteria extends Pick<SearchQuery, 'q'> {
  /**
   * Recency window from config (`SEARCH_MAX_AGE_DAYS`), never from the request. Sources drop
   * articles older than this; items without `publishedAt` are kept and sorted last.
   */
  maxAgeDays: number;
}

/** Aggregated news search across configured sources (SPEC §4). */
export interface SearchService {
  listSources(): SourceSummary[];
  /**
   * The whole merged result set for one search (the snapshot that gets paged), deduped and
   * sorted newest first. An empty `q` means the latest feed: no keyword filter.
   */
  search(criteria: SearchCriteria, signal?: AbortSignal): Promise<SearchOutcome>;
}
