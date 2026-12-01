import type { ArticleRef, ArticleSnapshot, HistoryQuery } from '@news-insight/shared';
import {
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorMessage } from '../lib/format';
import { useToast } from '../lib/toast';
import {
  AFFECTED_BY_READING_LIST,
  ANALYSIS_DETAIL_PREFIX,
  patchArticleFlags,
  patchReadingListMembership,
  READING_LIST_KEY,
  SEARCH_PREFIX,
} from './articleCache';
import { api, isCursorExpired } from './client';

export type HistoryFilter = Pick<HistoryQuery, 'q' | 'sentiment' | 'sourceId'>;
export interface SearchCriteria {
  q: string;
}

export const queryKeys = {
  sources: ['sources'] as const,
  search: (criteria: SearchCriteria) => [...SEARCH_PREFIX, criteria] as const,
  history: (filter: HistoryFilter) => ['analyses', 'list', filter] as const,
  analysis: (id: string) => [...ANALYSIS_DETAIL_PREFIX, id] as const,
  readingList: READING_LIST_KEY,
};

/** Shared "Load more" plumbing: the cursor of the next page, or `undefined` at the end. */
const cursorPaging = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (last: { nextCursor: string | null }) => last.nextCursor ?? undefined,
};

export function useSources() {
  return useQuery({ queryKey: queryKeys.sources, queryFn: api.sources, staleTime: Infinity });
}

/**
 * Search results or, with an empty `q`, the latest feed. Pages come from a server-side snapshot;
 * if it has expired (410) the search restarts from page 1 and `restarted` becomes true.
 */
export function useSearchFeed({ q }: SearchCriteria) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: queryKeys.search({ q }),
    queryFn: ({ pageParam, signal }) => api.search({ q, cursor: pageParam }, signal),
    ...cursorPaging,
  });

  const [restartedFor, setRestartedFor] = useState<string | null>(null);
  const expired = isCursorExpired(query.error);
  useEffect(() => {
    if (!expired) return;
    void queryClient
      .resetQueries({ queryKey: queryKeys.search({ q }), exact: true })
      .then(() => setRestartedFor(q));
  }, [expired, queryClient, q]);

  return { query, restarted: restartedFor === q };
}

export function useHistory(filter: HistoryFilter) {
  return useInfiniteQuery({
    queryKey: queryKeys.history(filter),
    queryFn: ({ pageParam, signal }) => api.history({ ...filter, cursor: pageParam }, signal),
    placeholderData: keepPreviousData,
    ...cursorPaging,
  });
}

export function useAnalysis(id: string) {
  return useQuery({
    queryKey: queryKeys.analysis(id),
    queryFn: ({ signal }) => api.analysis(id, signal),
  });
}

const readingListQuery = infiniteQueryOptions({
  queryKey: queryKeys.readingList,
  queryFn: ({ pageParam, signal }) => api.readingList({ cursor: pageParam }, signal),
  ...cursorPaging,
});

export const useReadingList = () => useInfiniteQuery(readingListQuery);

/** Total saved articles, for the nav badge (`undefined` until loaded). */
export function useReadingListCount() {
  return useInfiniteQuery(readingListQuery).data?.pages[0]?.total;
}

export function useAnalyze() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ article }: { article: ArticleRef; readingListId?: string }) =>
      api.analyze(article),
    onSuccess: ({ analysis }, { article, readingListId }) => {
      queryClient.setQueryData(
        queryKeys.analysis(analysis.id),
        readingListId ? { ...analysis, readingListId } : analysis,
      );
      patchArticleFlags(queryClient, article.url, { analysisId: analysis.id });
      void queryClient.invalidateQueries({ queryKey: ['analyses', 'list'] });
    },
  });
}

/** Placeholder id while a save is in flight (the button is disabled meanwhile). */
const PENDING_ID = 'pending';

const toSnapshot = ({ url, title, sourceId, outlet, publishedAt, snippet }: ArticleRef) =>
  ({ url, title, sourceId, outlet, publishedAt, snippet }) satisfies ArticleSnapshot;

/**
 * Add to / remove from the To Read list with an optimistic update of every cached view of the
 * article, rolled back if the request fails. Pass the current `readingListId` (if saved).
 */
export function useToggleReadingList() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      article,
      readingListId,
    }: {
      article: ArticleRef;
      readingListId?: string;
    }) => {
      if (readingListId) {
        await api.removeFromReadingList(readingListId);
        return null;
      }
      return (await api.addToReadingList(toSnapshot(article))).item;
    },
    onMutate: async ({ article, readingListId }) => {
      await Promise.all(
        AFFECTED_BY_READING_LIST.map((queryKey) => queryClient.cancelQueries({ queryKey })),
      );
      const previous = AFFECTED_BY_READING_LIST.flatMap((queryKey) =>
        queryClient.getQueriesData({ queryKey }),
      );
      patchArticleFlags(queryClient, article.url, {
        readingListId: readingListId ? null : PENDING_ID,
      });
      patchReadingListMembership(queryClient, article.url, readingListId ? 'removed' : 'added');
      return { previous };
    },
    onError: (error, _variables, context) => {
      for (const [queryKey, data] of context?.previous ?? []) {
        queryClient.setQueryData(queryKey, data);
      }
      toast.show(`Couldn’t update To Read: ${errorMessage(error)}`, 'error');
    },
    onSuccess: (item, { article }) => {
      if (item) patchArticleFlags(queryClient, article.url, { readingListId: item.id });
      toast.show(item ? 'Saved to To Read' : 'Removed from To Read');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.readingList }),
  });
}
