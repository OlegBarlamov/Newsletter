import type { ContentStatus, SentimentLabel } from '@news-insight/shared';
import type { ReactNode } from 'react';
import { capitalize } from '../lib/format';

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}

const GREEN = 'bg-emerald-50 text-emerald-800 ring-emerald-600/20';
const GREY = 'bg-slate-100 text-slate-700 ring-slate-500/20';
const RED = 'bg-rose-50 text-rose-800 ring-rose-600/20';
const AMBER = 'bg-amber-50 text-amber-800 ring-amber-600/20';
const VIOLET = 'bg-violet-50 text-violet-800 ring-violet-600/20';

const SENTIMENT_STYLES: Record<SentimentLabel, string> = {
  positive: GREEN,
  neutral: GREY,
  negative: RED,
  mixed: AMBER,
};

export function SentimentBadge({ label }: { label: SentimentLabel }) {
  return (
    <span title="How good or bad the news is, not the writing style.">
      <Badge className={SENTIMENT_STYLES[label]}>{capitalize(label)}</Badge>
    </span>
  );
}

const CONTENT_STATUS: Record<ContentStatus, { label: string; className: string; title: string }> = {
  full: { label: 'Full text', className: GREEN, title: 'The full article text was analyzed.' },
  partial: {
    label: 'Partial',
    className: AMBER,
    title: 'Only a short part of the article could be read, so it was not analyzed.',
  },
  paywalled: {
    label: 'Paywalled',
    className: VIOLET,
    title: 'The article is behind a paywall, so it was not analyzed.',
  },
  failed: {
    label: 'Unreadable',
    className: RED,
    title: 'The article page could not be read, so it was not analyzed.',
  },
};

export function ContentStatusBadge({
  status,
  truncated,
}: {
  status: ContentStatus;
  truncated: boolean;
}) {
  const s = CONTENT_STATUS[status];
  return (
    <span className="inline-flex items-center gap-1" title={s.title}>
      <Badge className={s.className}>{s.label}</Badge>
      {truncated && <Badge className={GREY}>truncated</Badge>}
    </span>
  );
}
