import type { Analysis } from '@news-insight/shared';
import { formatDateTime } from '../lib/format';
import { ContentStatusBadge } from './ContentStatusBadge';
import { ExternalLink } from './ExternalLink';
import { SentimentBadge, SentimentScoreBar } from './SentimentBadge';

/** Summary + sentiment for one article. All text is rendered as plain text. */
export function AnalysisPanel({ analysis }: { analysis: Analysis }) {
  const { sentiment } = analysis;
  return (
    <section aria-label="Analysis" className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <ContentStatusBadge status={analysis.contentStatus} truncated={analysis.inputTruncated} />
        {analysis.contentStatus !== 'full' && (
          <span className="text-xs text-slate-500">
            Based on limited content — the summary may be incomplete.
          </span>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">TL;DR</h3>
        <p className="mt-1 text-base text-slate-900">{analysis.tldr}</p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key points</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-800">
          {analysis.keyPoints.map((point, i) => (
            <li key={i}>{point}</li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sentiment</h3>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <SentimentBadge label={sentiment.label} />
          <SentimentScoreBar score={sentiment.score} label={sentiment.label} />
        </div>
        <p className="mt-2 text-slate-700">{sentiment.rationale}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
        <span>
          {analysis.llmProvider} · {analysis.llmModel} · analyzed{' '}
          <time dateTime={analysis.createdAt}>{formatDateTime(analysis.createdAt)}</time>
        </span>
        <ExternalLink href={analysis.article.url}>Original article</ExternalLink>
      </div>
    </section>
  );
}
