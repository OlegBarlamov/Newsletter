import type {
  ArticleRef,
  RefreshResponse,
  RefreshSourceResult,
  SourceStatus,
  SourceSummary,
} from '@news-insight/shared';
import { delay } from '../lib/delay';
import type { SourceStatusRecord, SourceStatusRepository } from '../repositories/types';
import { type NewsSource, type SourceInfo, SourceError } from '../sources/types';
import type { IngestService } from './types';

export interface MockIngestOptions {
  /** `REFRESH_COOLDOWN_MIN`: a source fetched (attempted) within this many minutes is skipped. */
  cooldownMin: number;
  /** Simulated latency of each source fetch. */
  latencyMs: number;
  /** Per-source timeout. */
  timeoutMs: number;
  /** How many items to ask each source for. */
  limit: number;
  /** `SEARCH_MAX_AGE_DAYS`, passed to the sources. */
  maxAgeDays: number;
  now?: () => Date;
  onSourceError?: (sourceId: string, err: unknown) => void;
}

/** Where fetched articles go; returns how many were new. */
export type ArticleSink = (articles: ArticleRef[], fetchedAt: Date) => Promise<number> | number;

const NEVER_FETCHED: SourceStatus = {
  lastFetchedAt: null,
  lastStatus: null,
  lastItems: null,
  lastError: null,
};

/**
 * Feed ingestion for wave 0b (G replaces it): fetches the latest feed of every latest-capable
 * source in parallel, hands the articles to `sink` and records `source_status`. A source whose
 * last fetch (successful or not) is within the cooldown is reported as `skipped` and its status
 * row is left as it was, unless `force` is set. Failures are per source: `error` with a
 * user-safe message, and the other sources still run.
 */
export class MockIngestService implements IngestService {
  private readonly now: () => Date;

  constructor(
    private readonly sources: NewsSource[],
    private readonly summaries: SourceInfo[],
    private readonly statuses: SourceStatusRepository,
    private readonly sink: ArticleSink,
    private readonly options: MockIngestOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async refresh({ force = false }: { force?: boolean } = {}): Promise<RefreshResponse> {
    const now = this.now();
    const rows = new Map((await this.statuses.list()).map((r) => [r.sourceId, r]));
    const cooldownMs = this.options.cooldownMin * 60_000;
    const inCooldown = (id: string) => {
      const row = rows.get(id);
      return row !== undefined && now.getTime() - Date.parse(row.lastFetchedAt) < cooldownMs;
    };

    const results = await Promise.all(
      this.sources
        .filter((s) => s.capabilities.latest)
        .map((source): Promise<RefreshSourceResult> =>
          !force && inCooldown(source.id)
            ? Promise.resolve({ id: source.id, status: 'skipped', items: 0 })
            : this.fetchOne(source, now),
        ),
    );
    return { sources: results };
  }

  async status(): Promise<SourceSummary[]> {
    const rows = new Map((await this.statuses.list()).map((r) => [r.sourceId, r]));
    return this.summaries.map((source) => {
      const row = rows.get(source.id);
      const status: SourceStatus = row
        ? {
            lastFetchedAt: row.lastFetchedAt,
            lastStatus: row.lastStatus,
            lastItems: row.lastItems,
            lastError: row.lastError,
          }
        : NEVER_FETCHED;
      return { ...source, status };
    });
  }

  private async fetchOne(source: NewsSource, now: Date): Promise<RefreshSourceResult> {
    const record: SourceStatusRecord = {
      sourceId: source.id,
      lastFetchedAt: now.toISOString(),
      lastStatus: 'ok',
      lastItems: 0,
      lastError: null,
    };
    let result: RefreshSourceResult;
    try {
      await delay(this.options.latencyMs);
      const signal = AbortSignal.timeout(this.options.timeoutMs);
      const articles = await source.fetch(
        { text: '', maxAgeDays: this.options.maxAgeDays, limit: this.options.limit },
        { signal },
      );
      await this.sink(articles, now);
      record.lastItems = articles.length;
      result = { id: source.id, status: 'ok', items: articles.length };
    } catch (err) {
      if (!(err instanceof SourceError)) this.options.onSourceError?.(source.id, err);
      const error =
        err instanceof SourceError ? err.message : `${source.name} is unavailable right now`;
      record.lastStatus = 'error';
      record.lastError = error;
      result = { id: source.id, status: 'error', items: 0, error };
    }
    await this.statuses.upsert(record);
    return result;
  }
}
