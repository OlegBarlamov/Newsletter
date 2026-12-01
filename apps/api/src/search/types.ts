import type { SearchQuery, SearchResponse } from '@news-insight/shared';

export type SearchRequest = Pick<SearchQuery, 'q' | 'cursor' | 'limit'>;

/**
 * Search and Top stories (SPEC §2 "Search", §5 `GET /api/search`). An empty `q` is the latest
 * feed. Paging is stateless: `nextCursor` is decoded on the next call, never looked up, and an
 * unreadable cursor throws a 400 `INVALID_CURSOR`. `warnings` are only returned for page 1.
 * The route attaches `analysisId` flags afterwards, so implementations may leave them out.
 */
export interface SearchService {
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse>;
}
