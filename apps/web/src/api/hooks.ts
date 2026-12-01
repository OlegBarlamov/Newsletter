import type { ArticleRef, HistoryQuery, SearchResponse } from '@news-insight/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, isCursorExpired } from './client';

export type HistoryFilter = Pick<HistoryQuery, 'q' | 'sentiment' | 'sourceId'>;
export interface SearchCriteria {
  q: string;
}

export const queryKeys = {
  sources: ['sources'] as const,
  search: (criteria: SearchCriteria) => ['search', criteria] as const,
  history: (filter: HistoryFilter) => ['analyses', 'list', filter] as const,
  analysis: (id: string) => ['analyses', 'detail', id] as const,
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

export function useAnalyze() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (article: ArticleRef) => api.analyze(article),
    onSuccess: ({ analysis }, article) => {
      queryClient.setQueryData(queryKeys.analysis(analysis.id), analysis);
      // Flag the article as analyzed in every cached search page that shows it.
      queryClient.setQueriesData<InfiniteData<SearchResponse>>({ queryKey: ['search'] }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                results: page.results.map((r) =>
                  r.url === article.url ? { ...r, analysisId: analysis.id } : r,
                ),
              })),
            }
          : data,
      );
      void queryClient.invalidateQueries({ queryKey: ['analyses', 'list'] });
    },
  });
}
