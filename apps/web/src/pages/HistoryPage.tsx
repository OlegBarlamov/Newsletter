import { SentimentLabelSchema, type SentimentLabel } from '@news-insight/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useHistory, useSources, type HistoryFilter } from '../api/hooks';
import { Button, ButtonLink } from '../components/Button';
import { ContentStatusBadge } from '../components/ContentStatusBadge';
import { SentimentBadge } from '../components/SentimentBadge';
import { EmptyState, ErrorState, LoadMore, Skeleton } from '../components/StateViews';
import { formatDateTime } from '../lib/format';
import { inputClass } from '../lib/styles';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const SENTIMENTS = SentimentLabelSchema.options;

function parseSentiment(value: string | null): SentimentLabel | undefined {
  const parsed = SentimentLabelSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function HistoryListSkeleton() {
  return (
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
  );
}

export function HistoryPage() {
  useDocumentTitle('History');
  const [params, setParams] = useSearchParams();
  const filter: HistoryFilter = {
    q: params.get('q') || undefined,
    sentiment: parseSentiment(params.get('sentiment')),
    sourceId: params.get('sourceId') || undefined,
  };

  // The text box follows the URL when it changes from outside (back/forward, "Clear filters").
  const urlQ = filter.q ?? '';
  const [text, setText] = useState(urlQ);
  const [syncedQ, setSyncedQ] = useState(urlQ);
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    if (urlQ !== text.trim()) setText(urlQ);
  }
  const trimmedText = text.trim();
  const debouncedText = useDebouncedValue(trimmedText, 300);

  // Push the settled text into the URL (replace, so typing doesn't flood the history stack).
  // A stale debounced value (the URL just changed) is ignored.
  useEffect(() => {
    if (debouncedText !== trimmedText) return;
    setParams(
      (prev) => {
        if ((prev.get('q') ?? '') === debouncedText) return prev;
        const next = new URLSearchParams(prev);
        if (debouncedText) next.set('q', debouncedText);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [debouncedText, trimmedText, setParams]);

  const setFilter = (key: 'sentiment' | 'sourceId', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  const clearFilters = () => {
    setText('');
    setParams({});
  };

  const sources = useSources();
  const history = useHistory(filter);
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];
  const hasFilters = Boolean(filter.q || filter.sentiment || filter.sourceId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">History</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Every article you have analyzed, newest first.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="history-q">
          Search history
        </label>
        <input
          id="history-q"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search titles and summaries"
          maxLength={200}
          className={`${inputClass} min-w-0 sm:flex-1`}
        />
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="history-sentiment">
            Sentiment
          </label>
          <select
            id="history-sentiment"
            value={filter.sentiment ?? ''}
            onChange={(e) => setFilter('sentiment', e.target.value)}
            className={`${inputClass} min-w-0 flex-1 sm:w-auto sm:flex-none`}
          >
            <option value="">All sentiments</option>
            {SENTIMENTS.map((s) => (
              <option key={s} value={s}>
                {s[0]!.toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="history-source">
            Source
          </label>
          <select
            id="history-source"
            value={filter.sourceId ?? ''}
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
        <HistoryListSkeleton />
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
              <Button size="sm" onClick={clearFilters}>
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
            <LoadMore
              hasNextPage={history.hasNextPage}
              isFetchingNextPage={history.isFetchingNextPage}
              onLoadMore={() => void history.fetchNextPage()}
            />
          )}
        </div>
      )}
    </div>
  );
}
