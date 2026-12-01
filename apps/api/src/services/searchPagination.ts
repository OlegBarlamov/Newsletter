import type { ArticleRef, SearchQuery, SearchWarning } from '@news-insight/shared';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../lib/cursor';
import { ApiError } from '../lib/errors';
import type { SearchService } from './searchService';
import type { SearchSnapshotCache } from './searchSnapshotCache';

export interface SearchPage {
  results: ArticleRef[];
  warnings: SearchWarning[];
  nextCursor: string | null;
}

const SearchCursorSchema = z.object({
  searchId: z.string().min(1),
  offset: z.number().int().min(0),
});

/**
 * Page through a search with the snapshot approach (SPEC §4). Without a cursor, run the search
 * and keep the merged list in the snapshot cache (only if there is more than one page).
 * With a cursor, read the next slice from the snapshot; a missing snapshot is a 410.
 */
export async function getSearchPage(
  query: SearchQuery,
  deps: {
    searchService: SearchService;
    searchSnapshots: SearchSnapshotCache;
    searchMaxAgeDays: number;
  },
  signal?: AbortSignal,
): Promise<SearchPage> {
  const { limit } = query;

  if (query.cursor) {
    const { searchId, offset } = decodeCursor(query.cursor, SearchCursorSchema);
    const snapshot = deps.searchSnapshots.get(searchId);
    if (!snapshot) {
      throw new ApiError(410, 'CURSOR_EXPIRED', 'This search has expired. Please run it again.');
    }
    const end = offset + limit;
    return {
      results: snapshot.slice(offset, end),
      warnings: [],
      nextCursor: end < snapshot.length ? encodeCursor({ searchId, offset: end }) : null,
    };
  }

  const { results, warnings } = await deps.searchService.search(
    { q: query.q, maxAgeDays: deps.searchMaxAgeDays },
    signal,
  );
  if (results.length <= limit) return { results, warnings, nextCursor: null };

  const searchId = deps.searchSnapshots.save(results);
  return {
    results: results.slice(0, limit),
    warnings,
    nextCursor: encodeCursor({ searchId, offset: limit }),
  };
}
