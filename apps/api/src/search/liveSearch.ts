import type { ArticleRef, SearchQuery, SearchResponse, SearchWarning } from '@news-insight/shared';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../lib/cursor';
import { normalizeUrl } from '../lib/url';
import type { SearchRequest, SearchService } from './types';

export interface LiveSearchCriteria extends Pick<SearchQuery, 'q'> {
  /**
   * Recency window from config (`SEARCH_MAX_AGE_DAYS`), never from the request. Sources drop
   * articles older than this; items without `publishedAt` are kept and sorted last.
   */
  maxAgeDays: number;
}

export interface LiveSearchOutcome {
  results: ArticleRef[];
  warnings: SearchWarning[];
}

/**
 * A live search across news sources that returns the whole merged result set, deduped and
 * sorted newest first (`SourceAggregator`, the old `MockSearchService`).
 */
export interface LiveSearch {
  search(criteria: LiveSearchCriteria, signal?: AbortSignal): Promise<LiveSearchOutcome>;
}

/** Keyset position: publication time (null = undated, sorted last) and normalized URL. */
const CursorSchema = z.object({
  at: z.iso.datetime({ offset: true }).nullable(),
  key: z.string().min(1),
});
type Position = z.infer<typeof CursorSchema>;

const positionOf = (a: ArticleRef): Position => ({ at: a.publishedAt, key: normalizeUrl(a.url) });

/** Negative when `a` comes first: newest first, undated last, then by URL. */
function compare(a: Position, b: Position): number {
  const ta = a.at === null ? -Infinity : Date.parse(a.at);
  const tb = b.at === null ? -Infinity : Date.parse(b.at);
  if (ta !== tb) return tb > ta ? 1 : -1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Interim `SearchService` that keeps the baseline behaviour (live source search on every
 * request) with stateless keyset cursors: each page re-runs the live search and returns the
 * items after the cursor position. Replaced by M-API's mock search and G's DB-first search.
 */
export class LiveSearchService implements SearchService {
  constructor(
    private readonly live: LiveSearch,
    private readonly options: { maxAgeDays: number },
  ) {}

  async search({ q, cursor, limit }: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor, CursorSchema);
    const { results, warnings } = await this.live.search(
      { q, maxAgeDays: this.options.maxAgeDays },
      signal,
    );
    const sorted = [...results].sort((a, b) => compare(positionOf(a), positionOf(b)));
    const rest = after ? sorted.filter((a) => compare(after, positionOf(a)) < 0) : sorted;
    const page = rest.slice(0, limit);
    const last = page.at(-1);
    return {
      results: page,
      warnings: after ? [] : warnings,
      nextCursor: rest.length > limit && last ? encodeCursor(positionOf(last)) : null,
    };
  }
}
