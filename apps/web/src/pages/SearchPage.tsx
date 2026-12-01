import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useSearch } from '../api/hooks';
import { ArticleCard } from '../components/ArticleCard';
import { Button } from '../components/Button';
import { LoadMore } from '../components/LoadMore';
import { ArticleListSkeleton, EmptyState, ErrorState } from '../components/StateViews';
import { inputClass } from '../lib/styles';
import { useDocumentTitle } from '../lib/useDocumentTitle';

/** Search, or "Top stories" when there is no query. Only `q` lives in the URL. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const search = useSearch(q);
  const results = search.data?.pages.flatMap((p) => p.results) ?? [];
  useDocumentTitle(q ? `“${q}”` : 'Top stories');

  // Searches only on Enter or the Search button.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    setParams(next ? { q: next } : {});
  };

  return (
    <div className="space-y-6">
      {/* `key` resets the input when `q` changes from outside (back/forward, "Clear search"). */}
      <form key={q} onSubmit={submit} role="search" className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
          >
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
          <label className="sr-only" htmlFor="search-q">
            Search news
          </label>
          <input
            id="search-q"
            name="q"
            type="search"
            defaultValue={q}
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
            {q ? 'Matching articles, newest first' : 'The latest articles, newest first'}
          </p>
        </div>
        {q && (
          <Button variant="ghost" size="sm" onClick={() => setParams({})}>
            Clear search
          </Button>
        )}
      </div>

      {search.isPending ? (
        <ArticleListSkeleton label={q ? 'Searching…' : 'Loading top stories…'} />
      ) : search.isError ? (
        <ErrorState
          title={q ? 'Search failed' : 'Could not load top stories'}
          error={search.error}
          onRetry={() => void search.refetch()}
        />
      ) : results.length === 0 ? (
        <EmptyState title="No articles found">
          {q ? 'Try a different or broader keyword.' : 'Please check back later.'}
        </EmptyState>
      ) : (
        <section aria-label={q ? 'Search results' : 'Top stories'} className="space-y-4">
          {results.map((r) => (
            <ArticleCard key={r.url} article={r} analysisId={r.analysisId} />
          ))}
          <LoadMore query={search} />
        </section>
      )}
    </div>
  );
}
