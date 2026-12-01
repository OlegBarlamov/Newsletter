import type { ArticleRef } from '@news-insight/shared';

export interface SourceRequest {
  /** Upper bound on how many articles to return. */
  limit: number;
  /** Only articles published strictly before this ISO 8601 time ("Load more"). */
  before?: string;
  signal?: AbortSignal;
}

/**
 * One news provider. The app talks to exactly one configured source through this interface
 * (`NEWS_SOURCE`), so adding a provider means writing one adapter and one line in
 * `sources/index.ts`.
 */
export interface NewsSource {
  /** Stable id, stored as `ArticleRef.sourceId` (e.g. `gnews`, `mock`). */
  id: string;
  /** Display name, used in error messages. */
  name: string;
  /** The newest articles ("Top stories"), newest first. */
  latest(req: SourceRequest): Promise<ArticleRef[]>;
  /** Keyword search, newest first. */
  search(query: string, req: SourceRequest): Promise<ArticleRef[]>;
}

/**
 * A source failure whose `message` is safe to show to users (no URLs with keys, no stacks),
 * e.g. "GNews daily limit reached". The search route turns it into `503 SOURCE_UNAVAILABLE`.
 */
export class SourceError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SourceError';
  }
}
