import type { AnalysisDetail, ReadingListResponse, SearchResponse } from '@news-insight/shared';
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Helpers that patch an article's flags in every cached list that shows it, so the UI stays
 * consistent (search pages, the To Read list, analysis detail) without refetching everything.
 * Articles are matched by their URL as returned by the API.
 */

export const SEARCH_PREFIX = ['search'] as const;
export const READING_LIST_KEY = ['reading-list'] as const;
export const ANALYSIS_DETAIL_PREFIX = ['analyses', 'detail'] as const;

/** `null` removes the flag. */
export interface FlagPatch {
  analysisId?: string;
  readingListId?: string | null;
}

function applyPatch<T extends { analysisId?: string; readingListId?: string }>(
  target: T,
  patch: FlagPatch,
): T {
  const next = { ...target };
  if (patch.analysisId !== undefined) next.analysisId = patch.analysisId;
  if (patch.readingListId === null) delete next.readingListId;
  else if (patch.readingListId !== undefined) next.readingListId = patch.readingListId;
  return next;
}

export function patchArticleFlags(queryClient: QueryClient, url: string, patch: FlagPatch) {
  queryClient.setQueriesData<InfiniteData<SearchResponse>>({ queryKey: SEARCH_PREFIX }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            results: page.results.map((r) => (r.url === url ? applyPatch(r, patch) : r)),
          })),
        }
      : data,
  );
  queryClient.setQueriesData<AnalysisDetail>({ queryKey: ANALYSIS_DETAIL_PREFIX }, (data) =>
    data && data.article.url === url ? applyPatch(data, patch) : data,
  );
  if (patch.analysisId !== undefined) {
    const analysisId = patch.analysisId;
    updateReadingList(queryClient, (page) => ({
      ...page,
      items: page.items.map((i) => (i.article.url === url ? { ...i, analysisId } : i)),
    }));
  }
}

/** Optimistically add/remove on the To Read list: adjusts `total` and drops removed items. */
export function patchReadingListMembership(
  queryClient: QueryClient,
  url: string,
  change: 'added' | 'removed',
) {
  updateReadingList(queryClient, (page) => ({
    ...page,
    items: change === 'removed' ? page.items.filter((i) => i.article.url !== url) : page.items,
    total: Math.max(0, page.total + (change === 'added' ? 1 : -1)),
  }));
}

function updateReadingList(
  queryClient: QueryClient,
  update: (page: ReadingListResponse) => ReadingListResponse,
) {
  queryClient.setQueryData<InfiniteData<ReadingListResponse>>(READING_LIST_KEY, (data) =>
    data ? { ...data, pages: data.pages.map(update) } : data,
  );
}

/** Everything an optimistic To Read update may touch, for cancel / snapshot / rollback. */
export const AFFECTED_BY_READING_LIST: QueryKey[] = [
  SEARCH_PREFIX,
  READING_LIST_KEY,
  ANALYSIS_DETAIL_PREFIX,
];
