import type { ArticleRef } from '@news-insight/shared';
import type { RssSourceConfig } from '../config';
import { fetchText, type FetchFn } from '../http';
import { matchesAllTerms } from '../text';
import { type NewsSource, type SourceContext, type SourceQuery, SourceError } from '../types';
import { parseFeed } from './parseFeed';

export interface RssSourceDeps {
  fetch?: FetchFn;
}

const newestFirst = (a: ArticleRef, b: ArticleRef) =>
  (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');

/** URLs to request for a search feed: the template with the query, one per page offset. */
export function searchFeedUrls(config: RssSourceConfig, text: string): string[] {
  if (!config.urlTemplate) return [];
  const base = config.urlTemplate.replace('{query}', encodeURIComponent(text));
  if (!config.pageParam) return [base];
  const sep = base.includes('?') ? '&' : '?';
  return Array.from(
    { length: config.maxPages },
    (_, page) => `${base}${sep}${config.pageParam}=${1 + page * config.pageSize}`,
  );
}

/**
 * Generic RSS/Atom source.
 * - Static `feeds`: support the latest feed; search filters items locally (all terms in title + snippet).
 * - Search feed `urlTemplate`: search only (Bing returns nothing for an empty query); fetches up to
 *   `maxPages` pages in parallel and unwraps publisher links via `linkParam`.
 */
export function createRssSource(config: RssSourceConfig, deps: RssSourceDeps = {}): NewsSource {
  const isSearchFeed = config.urlTemplate !== undefined;

  /** Fetch and parse several feed URLs; tolerates partial failure, throws if every URL fails. */
  async function fetchAll(urls: string[], ctx: SourceContext): Promise<ArticleRef[]> {
    const settled = await Promise.allSettled(
      urls.map(async (url) =>
        parseFeed(await fetchText(url, { fetch: deps.fetch, signal: ctx.signal }), {
          sourceId: config.id,
          fallbackOutlet: config.name,
          linkParam: config.linkParam,
        }),
      ),
    );
    const ok = settled.filter((r) => r.status === 'fulfilled');
    if (ok.length === 0) {
      const reason = (settled[0] as PromiseRejectedResult | undefined)?.reason;
      throw reason instanceof Error ? reason : new SourceError('Feed request failed');
    }
    return ok.flatMap((r) => r.value);
  }

  return {
    id: config.id,
    name: config.name,
    type: config.type,
    capabilities: { search: true, latest: !isSearchFeed },
    async fetch({ text, limit }: SourceQuery, ctx: SourceContext) {
      const query = text.trim();
      let items: ArticleRef[];
      if (isSearchFeed) {
        if (!query) return [];
        items = await fetchAll(searchFeedUrls(config, query), ctx);
      } else {
        items = await fetchAll(config.feeds ?? [], ctx);
        if (query)
          items = items.filter((a) => matchesAllTerms(`${a.title} ${a.snippet ?? ''}`, query));
      }
      return items.sort(newestFirst).slice(0, limit);
    },
  };
}
