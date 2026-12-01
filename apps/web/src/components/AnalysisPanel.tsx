import type { Analysis, ContentStatus, SentimentLabel } from '@news-insight/shared';
import { formatDateTime } from '../lib/format';
import { ContentStatusBadge, SentimentBadge } from './Badges';
import { ExternalLink } from './ExternalLink';

const CONTENT_NOTES: Record<ContentStatus, string | null> = {
  full: null,
  partial: 'Only part of the article was available — the summary may be incomplete.',
  paywalled: 'The article is paywalled — only the snippet was analyzed.',
  failed: 'The article text could not be extracted — the summary may be incomplete.',
};

const BAR_COLORS: Record<SentimentLabel, string> = {
  positive: 'bg-emerald-500',
  neutral: 'bg-slate-400',
  negative: 'bg-rose-500',
  mixed: 'bg-amber-500',
};

/** Horizontal bar from -1 (left) to +1 (right), filled from the centre to the score. */
function SentimentScoreBar({ score, label }: { score: number; label: SentimentLabel }) {
  const clamped = Math.max(-1, Math.min(1, score));
  const half = (Math.abs(clamped) / 2) * 100;
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-slate-500">-1</span>
      <div
        role="meter"
        aria-label="Sentiment score"
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={clamped}
        className="relative h-2 w-40 rounded-full bg-slate-200"
      >
        <div
          className={`absolute inset-y-0 rounded-full ${BAR_COLORS[label]}`}
          style={
            clamped >= 0 ? { left: '50%', width: `${half}%` } : { right: '50%', width: `${half}%` }
          }
        />
        <div className="absolute inset-y-[-2px] left-1/2 w-px bg-slate-500" />
      </div>
      <span className="text-xs text-slate-500">+1</span>
      <span className="ml-1 font-mono text-xs tabular-nums text-slate-700">
        {clamped > 0 ? '+' : ''}
        {clamped.toFixed(2)}
      </span>
    </div>
  );
}

/** Summary + sentiment for one article. All text is rendered as plain text. */
export function AnalysisPanel({ analysis }: { analysis: Analysis }) {
  const { sentiment } = analysis;
  const contentNote = CONTENT_NOTES[analysis.contentStatus];
  return (
    <section aria-label="Analysis" className="space-y-4 text-sm">
      <div className="space-y-1">
        <ContentStatusBadge status={analysis.contentStatus} truncated={analysis.inputTruncated} />
        {contentNote && <p className="text-xs text-slate-500">{contentNote}</p>}
        {analysis.inputTruncated && (
          <p className="text-xs text-slate-500">
            The article was long, so only its first part was analyzed.
          </p>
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
