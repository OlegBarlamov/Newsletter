import type { ArticleRef } from '@news-insight/shared';
import type { NewsSource, SourceRequest } from './types';

const MAX_ENTRIES = 50;

/**
 * Caches `latest` (Top stories and its "Load more" pages) to save news API requests; `search` is
 * not cached. The cache lives in this process only (on Vercel each function instance has its
 * own), which is fine here.
 */
export class CachedNewsSource implements NewsSource {
  readonly id: string;
  readonly name: string;
  private readonly entries = new Map<string, { articles: ArticleRef[]; storedAt: number }>();

  constructor(
    private readonly source: NewsSource,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.id = source.id;
    this.name = source.name;
  }

  async latest(req: SourceRequest): Promise<ArticleRef[]> {
    const key = `${req.limit}|${req.before ?? ''}`;
    const entry = this.entries.get(key);
    if (entry && this.now() - entry.storedAt < this.ttlMs) return entry.articles;
    this.entries.delete(key);

    // A failed call throws here, so errors are never stored.
    const articles = await this.source.latest(req);
    this.entries.set(key, { articles, storedAt: this.now() });
    // A Map keeps insertion order, so the first key is the oldest entry.
    if (this.entries.size > MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value!);
    return articles;
  }

  search(query: string, req: SourceRequest): Promise<ArticleRef[]> {
    return this.source.search(query, req);
  }
}
