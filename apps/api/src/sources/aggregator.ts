import { type ArticleRef, ArticleRefSchema, type SearchWarning } from '@news-insight/shared';
import { normalizeUrl } from '../lib/url';
import type { LiveSearch, LiveSearchCriteria, LiveSearchOutcome } from '../search/liveSearch';
import type { SearchSettings } from './config';
import type { SourceRegistry } from './registry';
import { type NewsSource, SourceError } from './types';

export interface SourceAggregatorOptions {
  now?: () => Date;
  /** Receives unexpected (non-`SourceError`) failures; users only see a generic warning for those. */
  onUnexpectedError?: (sourceId: string, err: unknown) => void;
}

class SourceTimeoutError extends SourceError {}

/** Prefer the copy with full text, then the one with the longer snippet. */
function better(a: ArticleRef, b: ArticleRef): ArticleRef {
  if (Boolean(a.fullText) !== Boolean(b.fullText)) return a.fullText ? a : b;
  return (b.snippet?.length ?? 0) > (a.snippet?.length ?? 0) ? b : a;
}

/** Newest first; items without a date go last. */
function byDateDesc(a: ArticleRef, b: ArticleRef): number {
  if (a.publishedAt === b.publishedAt) return 0;
  if (a.publishedAt === null) return 1;
  if (b.publishedAt === null) return -1;
  return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
}

/**
 * `LiveSearch` over the configured `NewsSource`s (SPEC §4): queries the capable sources in
 * parallel with a per-source timeout, turns failures into warnings, then normalizes, dedupes,
 * applies the recency window, sorts newest first and caps the merged list.
 */
export class SourceAggregator implements LiveSearch {
  private readonly now: () => Date;

  constructor(
    private readonly registry: SourceRegistry,
    private readonly settings: SearchSettings,
    private readonly options: SourceAggregatorOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  listSources() {
    return this.registry.summaries;
  }

  async search(
    { q, maxAgeDays }: LiveSearchCriteria,
    signal?: AbortSignal,
  ): Promise<LiveSearchOutcome> {
    const text = q.trim();
    const selected = this.registry.sources.filter((s) =>
      text ? s.capabilities.search : s.capabilities.latest,
    );
    const query = { text, maxAgeDays, limit: this.settings.maxResultsPerSource };
    const settled = await Promise.allSettled(selected.map((s) => this.fetchOne(s, query, signal)));

    const warnings: SearchWarning[] = [];
    const items: ArticleRef[] = [];
    settled.forEach((result, i) => {
      const source = selected[i]!;
      if (result.status === 'fulfilled') items.push(...result.value);
      else
        warnings.push({
          sourceId: source.id,
          message: this.describeFailure(source, result.reason),
        });
    });

    if (selected.length === 0) {
      warnings.push({
        message: text
          ? 'No search-capable news source is enabled.'
          : 'No news source with a latest feed is enabled.',
      });
    }

    return { results: this.merge(items, maxAgeDays), warnings };
  }

  private async fetchOne(
    source: NewsSource,
    query: { text: string; maxAgeDays: number; limit: number },
    signal?: AbortSignal,
  ): Promise<ArticleRef[]> {
    const ms = this.settings.perSourceTimeoutMs;
    const controller = new AbortController();
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    let timer: NodeJS.Timeout | undefined;
    // Race against a timer too, so a source that ignores its signal cannot stall the search.
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new SourceTimeoutError(`${source.name} timed out after ${ms / 1000}s`);
        controller.abort(err);
        reject(err);
      }, ms);
    });
    try {
      return await Promise.race([source.fetch(query, { signal: combined }), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private describeFailure(source: NewsSource, err: unknown): string {
    if (err instanceof SourceTimeoutError) return err.message;
    if (err instanceof SourceError) return `${source.name}: ${err.message}`;
    this.options.onUnexpectedError?.(source.id, err);
    return `${source.name} is unavailable right now`;
  }

  private merge(items: ArticleRef[], maxAgeDays: number): ArticleRef[] {
    const cutoff = this.now().getTime() - maxAgeDays * 86_400_000;
    const byUrl = new Map<string, ArticleRef>();
    for (const item of items) {
      // Drop anything that would break the response schema (adapters should not produce it).
      if (!ArticleRefSchema.safeParse(item).success) continue;
      if (item.publishedAt !== null && Date.parse(item.publishedAt) < cutoff) continue;
      const key = normalizeUrl(item.url);
      const existing = byUrl.get(key);
      byUrl.set(key, existing ? better(existing, item) : item);
    }
    return [...byUrl.values()].sort(byDateDesc).slice(0, this.settings.maxMergedResults);
  }
}
