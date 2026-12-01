import { SENTIMENT_LABELS, type SentimentLabel } from '@news-insight/shared';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useHistory, useSources } from '../api/hooks';
import { ContentStatusBadge, SentimentBadge } from '../components/Badges';
import { Button, ButtonLink } from '../components/Button';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { capitalize, formatDateTime } from '../lib/format';
import { inputClass } from '../lib/styles';
import { useDocumentTitle } from '../lib/useDocumentTitle';

/** Analyzed articles. All filters live in the URL (`q`, `sentiment`, `sourceId`). */
export function HistoryPage() {
  useDocumentTitle('History');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const sentimentParam = params.get('sentiment') as SentimentLabel | null;
  const sentiment =
    sentimentParam && SENTIMENT_LABELS.includes(sentimentParam) ? sentimentParam : undefined;
  const sourceId = params.get('sourceId') ?? '';
  const hasFilters = Boolean(q || sentiment || sourceId);

  const sources = useSources();
  const history = useHistory({ q: q || undefined, sentiment, sourceId: sourceId || undefined });
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];

  const setFilter = (key: 'q' | 'sentiment' | 'sourceId', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  // The text filter applies on Enter or the Search button; the selects apply on change.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilter('q', String(new FormData(event.currentTarget).get('q') ?? '').trim());
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">History</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Every article you have analyzed, newest first.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {/* `key` resets the input when `q` changes from outside (back/forward, "Clear filters"). */}
        <form key={q} onSubmit={submit} role="search" className="flex min-w-0 gap-2 sm:flex-1">
          <label className="sr-only" htmlFor="history-q">
            Search history
          </label>
          <input
            id="history-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search titles and summaries"
            maxLength={200}
            className={`${inputClass} min-w-0 flex-1`}
          />
          <Button type="submit">Search</Button>
        </form>
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="history-sentiment">
            Sentiment
          </label>
          <select
            id="history-sentiment"
            value={sentiment ?? ''}
            onChange={(e) => setFilter('sentiment', e.target.value)}
            className={`${inputClass} min-w-0 flex-1 sm:w-auto sm:flex-none`}
          >
            <option value="">All sentiments</option>
            {SENTIMENT_LABELS.map((s) => (
              <option key={s} value={s}>
                {capitalize(s)}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="history-source">
            Source
          </label>
          <select
            id="history-source"
            value={sourceId}
            onChange={(e) => setFilter('sourceId', e.target.value)}
            className={`${inputClass} min-w-0 flex-1 sm:w-auto sm:flex-none`}
          >
            <option value="">All sources</option>
            {sources.data?.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {history.isPending ? (
        <div role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Loading history…</span>
          <ul
            aria-hidden="true"
            className="divide-y divide-slate-200 overflow-hidden rounded-card border border-slate-200 bg-white"
          >
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="p-4">
                <Skeleton className="h-3 w-48" />
                <Skeleton className="mt-3 h-4 w-3/4" />
                <Skeleton className="mt-2 h-3 w-full" />
                <div className="mt-3 flex gap-2">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : history.isError && !history.data ? (
        <ErrorState
          title="Could not load history"
          error={history.error}
          onRetry={() => void history.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No analyses match these filters' : 'No analyses yet'}
          action={
            hasFilters ? (
              <Button size="sm" onClick={() => setParams({})}>
                Clear filters
              </Button>
            ) : (
              <ButtonLink to="/" variant="primary" size="sm">
                Find an article
              </ButtonLink>
            )
          }
        >
          {hasFilters ? 'Try a different filter.' : 'Analyze an article to see it here.'}
        </EmptyState>
      ) : (
        <div className={`space-y-4 ${history.isPlaceholderData ? 'opacity-60' : ''}`}>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-card border border-slate-200 bg-white shadow-card">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/history/${item.id}`}
                  className="block p-4 hover:bg-slate-50 focus-visible:-outline-offset-2"
                >
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{item.article.outlet}</span>
                    <span aria-hidden="true">·</span>
                    <span>analyzed {formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="mt-1 font-semibold break-words text-slate-900">
                    {item.article.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-700">{item.tldr}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <SentimentBadge label={item.sentiment.label} />
                    <ContentStatusBadge
                      status={item.contentStatus}
                      truncated={item.inputTruncated}
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {history.isFetchNextPageError ? (
            <ErrorState
              title="Could not load more"
              error={history.error}
              onRetry={() => void history.fetchNextPage()}
            />
          ) : (
            <div className="flex justify-center pt-2">
              {history.hasNextPage ? (
                <Button
                  loading={history.isFetchingNextPage}
                  onClick={() => void history.fetchNextPage()}
                >
                  {history.isFetchingNextPage ? 'Loading…' : 'Load more'}
                </Button>
              ) : (
                <p className="text-sm text-slate-500">You’re all caught up</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
