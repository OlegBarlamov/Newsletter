import type { SentimentLabel } from '@news-insight/shared';
import { Badge } from './Badge';

const STYLES: Record<SentimentLabel, string> = {
  positive: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  negative: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  mixed: 'bg-amber-50 text-amber-800 ring-amber-600/20',
};

const BAR_COLORS: Record<SentimentLabel, string> = {
  positive: 'bg-emerald-500',
  neutral: 'bg-slate-400',
  negative: 'bg-rose-500',
  mixed: 'bg-amber-500',
};

const LABELS: Record<SentimentLabel, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
  mixed: 'Mixed',
};

export function SentimentBadge({ label }: { label: SentimentLabel }) {
  return <Badge className={STYLES[label]}>{LABELS[label]}</Badge>;
}

/** Horizontal bar from -1 (left) to +1 (right), filled from the centre to the score. */
export function SentimentScoreBar({ score, label }: { score: number; label: SentimentLabel }) {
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
