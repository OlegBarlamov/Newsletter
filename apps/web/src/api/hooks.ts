import type { HistoryQuery, SearchResponse, SearchResult } from '@news-insight/shared';
import type { InfiniteData } from '@tanstack/react-query';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from './client';

export type HistoryFilter = Pick<HistoryQuery, 'q' | 'sentiment'>;

/** Search results or, with an empty `q`, the latest headlines; "Load more" asks for older ones. */
export function useSearch(q: string) {
  return useInfiniteQuery({
    queryKey: ['search', q],
    queryFn: ({ pageParam, signal }) => api.search(q, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}

/** Analyzed articles, newest first; "Load more" fetches the page at `nextOffset`. */
export function useHistory(filter: HistoryFilter) {
  return useInfiniteQuery({
    queryKey: ['analyses', 'list', filter],
    queryFn: ({ pageParam, signal }) => api.history({ ...filter, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useAnalysis(id: string) {
  return useQuery({
    queryKey: ['analyses', 'detail', id],
    queryFn: ({ signal }) => api.analysis(id, signal),
  });
}

export function useAnalyze() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (article: SearchResult) => api.analyze(article),
    onSuccess: ({ analysis }, article) => {
      queryClient.setQueryData(['analyses', 'detail', analysis.id], analysis);
      void queryClient.invalidateQueries({ queryKey: ['analyses', 'list'] });
      if (!analysis.result) return; // not summarized: search results keep their "Analyze" button
      // Flag the article as analyzed in every cached search result that shows it.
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
    },
  });
}
