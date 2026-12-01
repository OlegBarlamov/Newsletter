import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useSearchFeed } from '../api/hooks';
import { ArticleCard } from '../components/ArticleCard';
import { Button } from '../components/Button';
import { FeedRefresh } from '../components/FeedRefresh';
import { SearchIcon } from '../components/Icons';
import {
  ArticleListSkeleton,
  EmptyState,
  ErrorState,
  LoadMore,
  Notice,
} from '../components/StateViews';
import { inputClass } from '../lib/styles';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const SEARCH_DEBOUNCE_MS = 400;
/** Typing searches automatically from this length; Enter / "Search" works for any length. */
const MIN_AUTO_SEARCH_CHARS = 2;

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';

  // Keep the input in sync when the URL changes (back/forward, "Clear search").
  const [draft, setDraft] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);
  if (q !== syncedQ) {
    setSyncedQ(q);
    setDraft(q);
  }

  const feed = useSearchFeed({ q });
  const pages = feed.data?.pages ?? [];
  const results = pages.flatMap((p) => p.results);
  const warnings = pages[0]?.warnings ?? [];

  useDocumentTitle(q ? `“${q}”` : 'Top stories');

  // Only `q` lives in the URL; anything else (e.g. a legacy `days`) is dropped on navigation.
  const navigate = useCallback(
    (nextQ: string, options?: { replace?: boolean }) =>
      setParams(nextQ ? { q: nextQ } : {}, options),
    [setParams],
  );

  // Search as you type: once the draft has settled, put it in the URL. Refining a query
  // replaces the history entry so typing doesn't flood the back button.
  const trimmedDraft = draft.trim();
  const settledDraft = useDebouncedValue(trimmedDraft, SEARCH_DEBOUNCE_MS);
  useEffect(() => {
    // Ignore a stale value (e.g. right after back/forward changed `q` and the draft).
    if (settledDraft !== trimmedDraft || settledDraft === q) return;
    if (settledDraft.length < MIN_AUTO_SEARCH_CHARS) return;
    navigate(settledDraft, { replace: q !== '' });
  }, [settledDraft, trimmedDraft, q, navigate]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    navigate(draft.trim());
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    // Clearing the box (incl. the native "×") goes straight back to Top stories.
    if (value === '' && q) navigate('');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} role="search" className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <label className="sr-only" htmlFor="search-q">
            Search news
          </label>
          <input
            id="search-q"
            type="search"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder="Search recent news, e.g. “AI chips”"
            maxLength={200}
            className={`${inputClass} pl-10`}
          />
        </div>
        <Button type="submit" variant="primary">
          Search
        </Button>
      </form>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight break-words text-slate-900">
            {q ? `Results for “${q}”` : 'Top stories'}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {q
              ? 'Matching articles from all sources, newest first'
              : 'The latest articles from all sources, newest first'}
          </p>
        </div>
        {q && (
          <Button variant="ghost" size="sm" onClick={() => navigate('')}>
            Clear search
          </Button>
        )}
      </div>

      {!q && <FeedRefresh />}

      {feed.isPending ? (
        <ArticleListSkeleton label={q ? 'Searching sources…' : 'Loading top stories…'} />
      ) : feed.isError && !feed.data ? (
        <ErrorState
          title={q ? 'Search failed' : 'Could not load top stories'}
          error={feed.error}
          onRetry={() => void feed.refetch()}
        />
      ) : (
        <>
          {warnings.length > 0 && (
            <Notice tone="warning">
              <p className="font-medium">Some sources could not be searched:</p>
              <ul className="mt-1 list-disc pl-5">
                {warnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </Notice>
          )}
          {results.length === 0 ? (
            <EmptyState title="No articles found">
              {q ? 'Try a different or broader keyword.' : 'Please check back later.'}
            </EmptyState>
          ) : (
            <section aria-label={q ? 'Search results' : 'Top stories'} className="space-y-4">
              {results.map((r) => (
                <ArticleCard key={r.url} article={r} analysisId={r.analysisId} />
              ))}
              {feed.isFetchNextPageError ? (
                <ErrorState
                  title="Could not load more articles"
                  error={feed.error}
                  onRetry={() => void feed.fetchNextPage()}
                />
              ) : (
                <LoadMore
                  hasNextPage={feed.hasNextPage}
                  isFetchingNextPage={feed.isFetchingNextPage}
                  onLoadMore={() => void feed.fetchNextPage()}
                />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
