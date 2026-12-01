import type { RefreshResponse, RefreshSourceResult, SourceSummary } from '@news-insight/shared';
import { useRefreshFeed, useSources } from '../api/hooks';
import { formatRelativeTime } from '../lib/format';
import { cooldownEndsAt, lastUpdatedAt } from '../lib/sourceStatus';
import { useNow } from '../lib/useNow';
import { Button } from './Button';
import { CloseIcon, RefreshIcon } from './Icons';
import { ErrorState } from './StateViews';

/** Rounded, since `now` may lag by up to one tick of `useNow`. */
const minutesLeft = (ms: number) => Math.max(1, Math.round(ms / 60_000));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function UpdatedLabel({ sources, now }: { sources: SourceSummary[]; now: number }) {
  const updated = lastUpdatedAt(sources);
  if (!updated) return <>Not updated yet</>;
  // Never show "in 2 minutes" when the server clock is slightly ahead.
  const reference = new Date(Math.max(now, Date.parse(updated)));
  return (
    <>
      Updated <time dateTime={updated}>{formatRelativeTime(updated, reference)}</time>
    </>
  );
}

const RESULT_STYLES: Record<RefreshSourceResult['status'], string> = {
  ok: 'text-emerald-800',
  skipped: 'text-slate-600',
  error: 'text-rose-800',
};

function resultText(r: RefreshSourceResult) {
  switch (r.status) {
    case 'ok':
      return plural(r.items, 'item');
    case 'skipped':
      return 'skipped (refreshed recently)';
    case 'error':
      return `failed${r.error ? `: ${r.error}` : ''}`;
  }
}

function summaryHeadline({ sources }: RefreshResponse) {
  const count = (status: RefreshSourceResult['status']) =>
    sources.filter((s) => s.status === status).length;
  const ok = count('ok');
  const skipped = count('skipped');
  const failed = count('error');
  if (sources.length === 0) return 'No sources to refresh.';
  if (skipped === sources.length)
    return 'Already up to date — every source was refreshed recently.';
  const items = sources.reduce((sum, s) => sum + (s.status === 'ok' ? s.items : 0), 0);
  const parts = [`${plural(items, 'item')} from ${plural(ok, 'source')}`];
  if (skipped) parts.push(`${skipped} skipped`);
  if (failed) parts.push(`${failed} failed`);
  return `Refreshed: ${parts.join(' · ')}.`;
}

/** Per-source outcome of the last refresh (ok / skipped / error), shown inline. */
function RefreshSummary({
  result,
  names,
  onDismiss,
}: {
  result: RefreshResponse;
  names: Map<string, string>;
  onDismiss: () => void;
}) {
  const hasErrors = result.sources.some((s) => s.status === 'error');
  return (
    <div
      role="status"
      aria-label="Refresh summary"
      className={`rounded-card border p-3 text-sm ${
        hasErrors ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-slate-900">{summaryHeadline(result)}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss refresh summary"
          className="-m-1 rounded-sm p-1 text-slate-500 hover:text-slate-800"
        >
          <CloseIcon width={16} height={16} />
        </button>
      </div>
      {result.sources.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {result.sources.map((s) => (
            <li key={s.id} className="flex flex-wrap gap-x-2">
              <span className="font-medium text-slate-700">{names.get(s.id) ?? s.id}</span>
              <span className={RESULT_STYLES[s.status]}>{resultText(s)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * "Updated X ago" plus the Refresh button for Top stories. The button is disabled while a
 * refresh runs and while every enabled source is within its cooldown.
 */
export function FeedRefresh() {
  const sources = useSources();
  const refresh = useRefreshFeed();
  const list = sources.data?.sources ?? [];
  const cooldownEnd = cooldownEndsAt(list);
  const now = useNow(30_000, cooldownEnd);
  const coolingDown = cooldownEnd !== null && cooldownEnd > now;
  const names = new Map(list.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p aria-live="polite">
          {sources.isPending ? (
            'Checking sources…'
          ) : sources.isError ? (
            'Update status unavailable'
          ) : (
            <UpdatedLabel sources={list} now={now} />
          )}
          {coolingDown && !refresh.isPending && (
            <span className="text-slate-500">
              {' '}
              · next refresh in {minutesLeft(cooldownEnd - now)} min
            </span>
          )}
        </p>
        <Button
          size="sm"
          loading={refresh.isPending}
          disabled={coolingDown}
          title={coolingDown ? 'Sources were refreshed recently' : undefined}
          onClick={() => refresh.mutate()}
        >
          {!refresh.isPending && <RefreshIcon width={16} height={16} />}
          {refresh.isPending ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      {refresh.isError && (
        <ErrorState
          title="Refresh failed"
          error={refresh.error}
          onRetry={coolingDown ? undefined : () => refresh.mutate()}
        />
      )}
      {refresh.isSuccess && (
        <RefreshSummary result={refresh.data} names={names} onDismiss={() => refresh.reset()} />
      )}
    </div>
  );
}
