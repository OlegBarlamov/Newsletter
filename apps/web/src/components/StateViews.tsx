import type { ReactNode } from 'react';
import { errorMessage } from '../lib/format';
import { Button } from './Button';

/** Announces loading to screen readers while showing a visual placeholder. */
function LoadingRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rounded-md bg-slate-200 motion-safe:animate-pulse ${className}`} />;
}

export function ArticleListSkeleton({
  count = 3,
  label = 'Loading articles…',
}: {
  count?: number;
  label?: string;
}) {
  return (
    <LoadingRegion label={label}>
      <div className="space-y-4">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="rounded-card border border-slate-200 bg-white p-5 shadow-card">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="mt-3 h-5 w-4/5" />
            <Skeleton className="mt-3 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
            <div className="mt-4 flex gap-3">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-28" />
            </div>
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function AnalysisPanelSkeleton({ label = 'Loading analysis…' }: { label?: string }) {
  return (
    <LoadingRegion label={label}>
      <div className="space-y-4">
        <Skeleton className="h-5 w-20 rounded-full" />
        <div>
          <Skeleton className="h-3 w-12" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-3/4" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-11/12" />
          <Skeleton className="h-3 w-10/12" />
          <Skeleton className="h-3 w-9/12" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-48" />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** An error box. Shows `message` when given, otherwise the error's own message. */
export function ErrorState({
  error,
  message,
  title = 'Something went wrong',
  onRetry,
}: {
  error?: unknown;
  message?: string;
  title?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-card border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
    >
      <p className="font-medium">{title}</p>
      <p className="mt-1">{message ?? errorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-card border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warning';
  children: ReactNode;
}) {
  const styles =
    tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : 'border-brand-200 bg-brand-50 text-brand-800';
  return (
    <div role="status" className={`rounded-card border p-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

/** Footer for paged lists: "Load more" while there is a next page, then an end state. */
export function LoadMore({
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
}) {
  return (
    <div className="flex justify-center pt-2">
      {hasNextPage ? (
        <Button loading={isFetchingNextPage} onClick={onLoadMore}>
          {isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      ) : (
        <p className="text-sm text-slate-500">You’re all caught up</p>
      )}
    </div>
  );
}
