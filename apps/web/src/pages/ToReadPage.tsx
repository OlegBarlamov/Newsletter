import { useReadingList } from '../api/hooks';
import { ArticleCard } from '../components/ArticleCard';
import { ButtonLink } from '../components/Button';
import { ArticleListSkeleton, EmptyState, ErrorState, LoadMore } from '../components/StateViews';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function ToReadPage() {
  useDocumentTitle('To Read');
  const list = useReadingList();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">To Read</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {list.data && total > 0
            ? `${total} saved article${total === 1 ? '' : 's'}, most recently saved first.`
            : 'Articles you bookmark show up here.'}
        </p>
      </div>

      {list.isPending ? (
        <ArticleListSkeleton label="Loading your To Read list…" />
      ) : list.isError && !list.data ? (
        <ErrorState
          title="Could not load your To Read list"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          action={
            <ButtonLink to="/" variant="primary" size="sm">
              Browse top stories
            </ButtonLink>
          }
        >
          Use the bookmark on any article to save it for later.
        </EmptyState>
      ) : (
        <section aria-label="Saved articles" className="space-y-4">
          {items.map((item) => (
            <ArticleCard
              key={item.id}
              article={item.article}
              analysisId={item.analysisId}
              readingListId={item.id}
            />
          ))}
          {list.isFetchNextPageError ? (
            <ErrorState
              title="Could not load more"
              error={list.error}
              onRetry={() => void list.fetchNextPage()}
            />
          ) : (
            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              onLoadMore={() => void list.fetchNextPage()}
            />
          )}
        </section>
      )}
    </div>
  );
}
