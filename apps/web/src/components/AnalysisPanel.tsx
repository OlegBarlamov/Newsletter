import type { Analysis, ContentStatus, SentimentLabel } from '@news-insight/shared';
import type { ReactNode } from 'react';
import { formatDateTime } from '../lib/format';
import { ContentStatusBadge, SentimentBadge } from './Badges';
import { ExternalLink } from './ExternalLink';

/** Why an article was not summarized (`result` is null). The LLM only gets the full text. */
const NOT_ANALYZED: Record<ContentStatus, string> = {
  full: 'This article has not been summarized.',
  partial:
    'Only a short part of the article could be read, so it was not summarized: a summary of a fragment would be misleading.',
  paywalled:
    'This article is behind a paywall, so it was not summarized. You can read it on the publisher’s site.',
  failed: 'The article page could not be read, so it was not summarized. You can try again later.',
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

/**
 * Summary + sentiment for one article, or why there is none. All text is rendered as plain text.
 * `action` (e.g. a "Try again" button) is shown when the article was not summarized.
 */
export function AnalysisPanel({ analysis, action }: { analysis: Analysis; action?: ReactNode }) {
  const { result } = analysis;
  if (!result) {
    return (
      <section aria-label="Analysis" className="space-y-3 text-sm">
        <ContentStatusBadge status={analysis.contentStatus} truncated={false} />
        <p className="text-slate-700">{NOT_ANALYZED[analysis.contentStatus]}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <span>
            checked <time dateTime={analysis.createdAt}>{formatDateTime(analysis.createdAt)}</time>
          </span>
          <span className="flex items-center gap-3">
            {action}
            <ExternalLink href={analysis.article.url}>Original article</ExternalLink>
          </span>
        </div>
      </section>
    );
  }

  const { sentiment } = result;
  return (
    <section aria-label="Analysis" className="space-y-4 text-sm">
      <div className="space-y-1">
        <ContentStatusBadge status={analysis.contentStatus} truncated={result.inputTruncated} />
        {result.inputTruncated && (
          <p className="text-xs text-slate-500">
            The article was long, so only its first part was analyzed.
          </p>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">TL;DR</h3>
        <p className="mt-1 text-base text-slate-900">{result.tldr}</p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key points</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-800">
          {result.keyPoints.map((point, i) => (
            <li key={i}>{point}</li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sentiment</h3>
        <p className="text-xs text-slate-500">
          How good or bad the news is, not the writing style.
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <SentimentBadge label={sentiment.label} />
          <SentimentScoreBar score={sentiment.score} label={sentiment.label} />
        </div>
        <p className="mt-2 text-slate-700">{sentiment.rationale}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
        <span>
          {result.llmProvider} · {result.llmModel} · analyzed{' '}
          <time dateTime={analysis.createdAt}>{formatDateTime(analysis.createdAt)}</time>
        </span>
        <ExternalLink href={analysis.article.url}>Original article</ExternalLink>
      </div>
    </section>
  );
}
