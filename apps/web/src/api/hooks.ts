import type { ArticleRef, HistoryQuery, SearchResponse } from '@news-insight/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from './client';

export type HistoryFilter = Pick<HistoryQuery, 'q' | 'sentiment' | 'sourceId'>;

export function useSources() {
  return useQuery({ queryKey: ['sources'], queryFn: api.sources, staleTime: Infinity });
}

/** Search results or, with an empty `q`, the latest headlines. */
export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) => api.search(q, signal),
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
    mutationFn: (article: ArticleRef) => api.analyze(article),
    onSuccess: ({ analysis }, article) => {
      queryClient.setQueryData(['analyses', 'detail', analysis.id], analysis);
      // Flag the article as analyzed in every cached search result that shows it.
      queryClient.setQueriesData<SearchResponse>({ queryKey: ['search'] }, (data) =>
        data
          ? {
              results: data.results.map((r) =>
                r.url === article.url ? { ...r, analysisId: analysis.id } : r,
              ),
            }
          : data,
      );
      void queryClient.invalidateQueries({ queryKey: ['analyses', 'list'] });
    },
  });
}
