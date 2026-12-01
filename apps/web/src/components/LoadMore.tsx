import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { Button } from './Button';
import { ErrorState } from './StateViews';

/** "Load more" under a list from `useInfiniteQuery`, or "all caught up" when there is no next page. */
export function LoadMore({ query }: { query: UseInfiniteQueryResult }) {
  if (query.isFetchNextPageError) {
    return (
      <ErrorState
        title="Could not load more"
        error={query.error}
        onRetry={() => void query.fetchNextPage()}
      />
    );
  }
  return (
    <div className="flex justify-center pt-2">
      {query.hasNextPage ? (
        <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      ) : (
        <p className="text-sm text-slate-500">You’re all caught up</p>
      )}
    </div>
  );
}
