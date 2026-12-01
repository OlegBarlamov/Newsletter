import { Link, useParams } from 'react-router';
import { ApiRequestError } from '../api/client';
import { useAnalysis } from '../api/hooks';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { BookmarkButton } from '../components/BookmarkButton';
import { AnalysisPanelSkeleton, ErrorState, Skeleton } from '../components/StateViews';
import { formatDateTime } from '../lib/format';
import { linkClass } from '../lib/styles';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function AnalysisDetailPage() {
  const { id = '' } = useParams();
  const analysis = useAnalysis(id);
  const notFound = analysis.error instanceof ApiRequestError && analysis.error.status === 404;
  useDocumentTitle(analysis.data?.article.title ?? (notFound ? 'Analysis not found' : 'Analysis'));

  return (
    <div className="space-y-4">
      <Link to="/history" className={`inline-block text-sm ${linkClass}`}>
        <span aria-hidden="true">← </span>Back to history
      </Link>
      {analysis.isPending ? (
        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-card sm:p-6">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="mt-3 mb-6 h-7 w-4/5" />
          <AnalysisPanelSkeleton />
        </div>
      ) : analysis.isError ? (
        <ErrorState
          title={notFound ? 'Analysis not found' : 'Could not load analysis'}
          error={analysis.error}
          onRetry={notFound ? undefined : () => void analysis.refetch()}
        />
      ) : (
        <article className="rounded-card border border-slate-200 bg-white p-4 shadow-card sm:p-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{analysis.data.article.outlet}</span>
                <span aria-hidden="true">·</span>
                <span>published {formatDateTime(analysis.data.article.publishedAt)}</span>
              </div>
              <h1 className="mt-1 mb-4 text-xl font-semibold break-words text-slate-900 sm:text-2xl">
                {analysis.data.article.title}
              </h1>
            </div>
            <BookmarkButton
              article={analysis.data.article}
              readingListId={analysis.data.readingListId}
            />
          </div>
          <AnalysisPanel analysis={analysis.data} />
        </article>
      )}
    </div>
  );
}
