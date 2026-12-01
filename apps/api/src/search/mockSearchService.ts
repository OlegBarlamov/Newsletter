import type { SearchResponse, SearchWarning } from '@news-insight/shared';
import { delay } from '../lib/delay';
import { decodeKeysetCursor, encodeKeysetCursor } from '../repositories/keysetCursor';
import { type NewsSource, SourceError } from '../sources/types';
import type { MockArticleStore } from './mockArticleStore';
import type { SearchRequest, SearchService } from './types';

export interface MockSearchOptions {
  /** `SEARCH_MIN_RESULTS`: fewer stored matches on page 1 triggers a simulated live fetch. */
  minResults: number;
  /** `SEARCH_MAX_AGE_DAYS`: older articles never match. */
  maxAgeDays: number;
  /** Simulated latency of a live fetch. */
  latencyMs: number;
  now?: () => Date;
  onSourceError?: (sourceId: string, err: unknown) => void;
}

const DAY_MS = 86_400_000;

/**
 * Search over the mock article store, shaped like the DB-first search G builds (SPEC §2):
 * substring match on every term, newest first, stateless keyset cursor on (`sortAt`, URL).
 * On page 1 of a keyword search with fewer than `minResults` matches, it simulates a live fetch:
 * it asks every search-capable source, stores what is new and runs the query again. Source
 * failures become `warnings` (`fail` and `quota` in the query trigger them; `rare` shows new
 * articles arriving). An empty query is Top stories and never fetches.
 */
export class MockSearchService implements SearchService {
  private readonly now: () => Date;

  constructor(
    private readonly store: MockArticleStore,
    private readonly sources: NewsSource[],
    private readonly options: MockSearchOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async search({ q, cursor, limit }: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const after = decodeKeysetCursor(cursor);
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const now = this.now();
    const since = new Date(now.getTime() - this.options.maxAgeDays * DAY_MS).toISOString();

    const warnings: SearchWarning[] = [];
    if (!after && terms.length > 0 && this.store.count(terms, since) < this.options.minResults) {
      warnings.push(...(await this.liveFetch(q.trim(), now, signal)));
    }

    const page = this.store.search(terms, since, { limit, after });
    return { results: page.items, warnings, nextCursor: encodeKeysetCursor(page.next) };
  }

  private async liveFetch(text: string, now: Date, signal?: AbortSignal) {
    await delay(this.options.latencyMs);
    const selected = this.sources.filter((s) => s.capabilities.search);
    const ctx = { signal: signal ?? new AbortController().signal };
    const query = { text, maxAgeDays: this.options.maxAgeDays, limit: 50 };
    const settled = await Promise.allSettled(selected.map((s) => s.fetch(query, ctx)));

    const warnings: SearchWarning[] = [];
    settled.forEach((result, i) => {
      const source = selected[i]!;
      if (result.status === 'fulfilled') {
        this.store.insertMany(result.value, now);
        return;
      }
      if (!(result.reason instanceof SourceError)) {
        this.options.onSourceError?.(source.id, result.reason);
      }
      warnings.push({
        sourceId: source.id,
        message:
          result.reason instanceof SourceError
            ? result.reason.message
            : `${source.name} is unavailable right now`,
      });
    });
    return warnings;
  }
}
