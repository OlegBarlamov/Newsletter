import type { ArticleRef, SourceSummary } from '@news-insight/shared';

/** A configured source as listed by `/api/sources`, before its ingestion status is attached. */
export type SourceInfo = Pick<SourceSummary, 'id' | 'name' | 'enabled'>;

export interface SourceQuery {
  /** Keywords; an empty string means "latest feed" (no keyword filter). */
  text: string;
  /** Recency window; sources may use it to narrow the request (the aggregator filters anyway). */
  maxAgeDays: number;
  /** Upper bound on how many items this source should return. */
  limit: number;
}

export interface SourceContext {
  signal: AbortSignal;
}

export interface SourceCapabilities {
  /** Can answer a keyword query. */
  search: boolean;
  /** Can return the newest articles without a query. */
  latest: boolean;
}

/**
 * One news provider. The aggregator only depends on this interface, so adding a provider means
 * writing one adapter and registering it in `registry.ts`.
 */
export interface NewsSource {
  id: string;
  name: string;
  /** Adapter type from `config/sources.json` (e.g. `rss`, `guardian`). */
  type: string;
  capabilities: SourceCapabilities;
  fetch(query: SourceQuery, ctx: SourceContext): Promise<ArticleRef[]>;
}

/** A source failure whose `message` is safe to show to users (no URLs with keys, no stacks). */
export class SourceError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SourceError';
  }
}
