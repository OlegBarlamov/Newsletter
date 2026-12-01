import type { ContentStatus } from '@news-insight/shared';
import { Badge } from './Badge';

const STATUS: Record<ContentStatus, { label: string; className: string; title: string }> = {
  full: {
    label: 'Full text',
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
    title: 'The full article text was analyzed.',
  },
  partial: {
    label: 'Partial',
    className: 'bg-amber-50 text-amber-800 ring-amber-600/20',
    title: 'Only part of the article (e.g. the snippet) was available.',
  },
  paywalled: {
    label: 'Paywalled',
    className: 'bg-violet-50 text-violet-800 ring-violet-600/20',
    title: 'The article is behind a paywall; only the snippet was analyzed.',
  },
  failed: {
    label: 'Failed',
    className: 'bg-rose-50 text-rose-800 ring-rose-600/20',
    title: 'The article text could not be extracted.',
  },
};

export function ContentStatusBadge({
  status,
  truncated = false,
}: {
  status: ContentStatus;
  truncated?: boolean;
}) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1" title={s.title}>
      <Badge className={s.className}>{s.label}</Badge>
      {truncated && (
        <Badge className="bg-slate-100 text-slate-700 ring-slate-500/20">truncated</Badge>
      )}
    </span>
  );
}
