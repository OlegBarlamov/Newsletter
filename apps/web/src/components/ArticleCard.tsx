import type { SearchResult } from '@news-insight/shared';
import { Link } from 'react-router';
import { useAnalyze } from '../api/hooks';
import { describeAnalyzeError } from '../lib/apiErrors';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { linkClass } from '../lib/styles';
import { AnalysisPanel } from './AnalysisPanel';
import { Button, ButtonLink } from './Button';
import { ExternalLink } from './ExternalLink';
import { AnalysisPanelSkeleton, ErrorState } from './StateViews';

/** One article in the search results. Analyzing expands the card inline. */
export function ArticleCard({
  article,
  analysisId,
}: {
  article: SearchResult;
  analysisId?: string;
}) {
  const analyze = useAnalyze();
  const analysis = analyze.data?.analysis;
  const existingId = analysis ? undefined : analysisId;
  const runAnalysis = () => analyze.mutate(article);
  const analyzeError = analyze.isError ? describeAnalyzeError(analyze.error) : null;

  return (
    <article className="rounded-card border border-slate-200 bg-white p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        <span className="font-medium text-slate-700">{article.outlet || article.sourceId}</span>
        <span aria-hidden="true">·</span>
        <time
          dateTime={article.publishedAt ?? undefined}
          title={formatDateTime(article.publishedAt)}
        >
          {formatRelativeTime(article.publishedAt)}
        </time>
      </div>
      <h2 className="mt-1 text-base leading-snug font-semibold break-words text-slate-900 sm:text-lg">
        {article.title}
      </h2>
      {article.snippet && (
        <p className="mt-1 line-clamp-3 text-sm break-words text-slate-700">{article.snippet}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {existingId ? (
          <ButtonLink to={`/history/${existingId}`} size="sm">
            View analysis
          </ButtonLink>
        ) : analysis ? (
          <Link to={`/history/${analysis.id}`} className={`text-sm ${linkClass}`}>
            Open detail page <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <Button variant="primary" size="sm" loading={analyze.isPending} onClick={runAnalysis}>
            {analyze.isPending ? 'Analyzing…' : 'Analyze'}
          </Button>
        )}
        <ExternalLink href={article.url}>Read original</ExternalLink>
      </div>

      {analyze.isPending && (
        <div className="mt-4 rounded-control border border-slate-200 bg-slate-50 p-4">
          <AnalysisPanelSkeleton label="Fetching the article and generating the analysis…" />
        </div>
      )}
      {analyzeError && (
        <div className="mt-4">
          <ErrorState
            title={analyzeError.title}
            message={analyzeError.message}
            onRetry={runAnalysis}
          />
        </div>
      )}
      {analysis && (
        <div className="mt-4 rounded-control border border-slate-200 bg-slate-50 p-4">
          {analyze.data?.cached && (
            <p className="mb-3 text-xs text-slate-500">
              Previously analyzed — showing the stored result.
            </p>
          )}
          <AnalysisPanel
            analysis={analysis}
            action={
              <Button size="sm" variant="ghost" onClick={runAnalysis}>
                Try again
              </Button>
            }
          />
        </div>
      )}
    </article>
  );
}
