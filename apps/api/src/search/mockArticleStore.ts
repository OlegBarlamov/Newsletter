import type { ArticleRef } from '@news-insight/shared';
import { normalizeUrl } from '../lib/url';
import { toSortAt } from '../repositories/mappers';
import type { KeysetPosition, Page, PageRequest } from '../repositories/types';
import type { Sources } from '../sources';
import { FixtureSource } from '../sources/fixture';

interface StoredArticle {
  /** Keyset position: `sortAt` and the normalized URL (stable across app instances). */
  position: KeysetPosition;
  article: ArticleRef;
}

/** Negative when `a` comes first: newest first, then by id. */
const compareNewestFirst = (a: KeysetPosition, b: KeysetPosition) =>
  b.at.localeCompare(a.at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/**
 * The mock "articles table": what `MockIngestService` and `MockSearchService` share in mock mode.
 * Keyed by normalized URL; inserting an existing URL is a no-op, like `insertManyIgnoreExisting`.
 */
export class MockArticleStore {
  private readonly byUrl = new Map<string, StoredArticle>();

  /** Store the articles whose URL is new; returns how many were inserted. */
  insertMany(articles: ArticleRef[], fetchedAt: Date): number {
    let inserted = 0;
    for (const article of articles) {
      const id = normalizeUrl(article.url);
      if (this.byUrl.has(id)) continue;
      const at = toSortAt(article.publishedAt, fetchedAt.toISOString());
      this.byUrl.set(id, { position: { at, id }, article });
      inserted++;
    }
    return inserted;
  }

  get size() {
    return this.byUrl.size;
  }

  /** How many articles `search` would match in total. */
  count(terms: string[], since: string): number {
    return this.matching(terms, since).length;
  }

  /**
   * Articles with `sortAt >= since` where every term appears in the title or snippet
   * (case-insensitive), newest first, keyset-paged on (`sortAt`, normalized URL).
   */
  search(terms: string[], since: string, { limit, after }: PageRequest): Page<ArticleRef> {
    const sorted = this.matching(terms, since).sort((a, b) =>
      compareNewestFirst(a.position, b.position),
    );
    const rest = after ? sorted.filter((s) => compareNewestFirst(after, s.position) < 0) : sorted;
    const page = rest.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((s) => s.article),
      next: rest.length > limit && last ? last.position : null,
    };
  }

  private matching(terms: string[], since: string): StoredArticle[] {
    return [...this.byUrl.values()].filter(({ position, article }) => {
      if (position.at < since) return false;
      const haystack = `${article.title} ${article.snippet ?? ''}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }
}

const stores = new WeakMap<Sources, MockArticleStore>();

/**
 * The store for one set of sources (one app), seeded with the fixture articles that count as
 * already ingested. `compose` passes the same `Sources` to search and ingestion, so they share it.
 */
export function mockStoreFor(sources: Sources, now: () => Date = () => new Date()) {
  let store = stores.get(sources);
  if (!store) {
    store = new MockArticleStore();
    const fixtures = sources.registry.sources.filter((s) => s instanceof FixtureSource);
    // Anchored to the minute like the fixture timestamps, so `sortAt` is stable too.
    const at = new Date(Math.floor(now().getTime() / 60_000) * 60_000);
    store.insertMany(
      fixtures.flatMap((s) => s.initialArticles()),
      at,
    );
    stores.set(sources, store);
  }
  return store;
}
